package com.dh.dentalClinicMVC.service.impl;

import com.dh.dentalClinicMVC.entity.Appointment;
import com.dh.dentalClinicMVC.entity.AppointmentInterval;
import com.dh.dentalClinicMVC.exception.DuplicateResourceException;
import com.dh.dentalClinicMVC.exception.InvalidStatusTransitionException;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import jakarta.persistence.EntityManager;
import java.util.List;
import java.util.Optional;
import java.util.stream.LongStream;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Serializes competing appointment writes with row locks held until the caller's transaction ends.
 * Lock order is always the appointment row first, then participant rows by ascending id.
 *
 * <p>Callers must run at READ_COMMITTED so reads made after a lock see the latest committed data.
 */
@Component
@Transactional(propagation = Propagation.MANDATORY)
public class AppointmentScheduleGuard {

  private final IAppointmentRepository appointmentRepository;
  private final EntityManager entityManager;

  public AppointmentScheduleGuard(
      IAppointmentRepository appointmentRepository, EntityManager entityManager) {
    this.appointmentRepository = appointmentRepository;
    this.entityManager = entityManager;
  }

  /** Locks an existing appointment and returns its current state. */
  public Optional<Appointment> lockAppointment(Long id) {
    if (appointmentRepository.lockById(id).isEmpty()) {
      return Optional.empty();
    }
    Optional<Appointment> appointment = appointmentRepository.findById(id);
    // The request-scoped persistence context may already hold a copy read before the lock.
    appointment.ifPresent(entityManager::refresh);
    return appointment;
  }

  /**
   * Locks both participants and rejects an interval that overlaps one of their active appointments.
   *
   * <p>The start check is repeated here on purpose: schedule validation lets an unchanged stored
   * date and time through, but reserving that slot again, for instance after changing the dentist
   * or patient, requires a start within hours and on the grid.
   */
  public void reserve(
      Long dentistId,
      Long patientId,
      AppointmentScheduleValidator.ValidatedSchedule schedule,
      int durationMinutes,
      @Nullable Long excludedId) {
    AppointmentScheduleValidator.requireReservableStart(schedule.time(), durationMinutes);
    LongStream.of(dentistId, patientId).sorted().forEach(appointmentRepository::lockUserById);

    AppointmentInterval requested = new AppointmentInterval(schedule.time(), durationMinutes);
    if (overlapsAny(
        requested,
        appointmentRepository.findActiveIntervalsByDentist(
            dentistId, schedule.date(), excludedId))) {
      throw new DuplicateResourceException("El odontólogo ya tiene un turno en esa fecha y hora");
    }
    if (overlapsAny(
        requested,
        appointmentRepository.findActiveIntervalsByPatient(
            patientId, schedule.date(), excludedId))) {
      throw new DuplicateResourceException("El paciente ya tiene un turno en ese horario");
    }
  }

  /**
   * Locks the dentist row and rejects having more than one {@code IN_PROGRESS} appointment at the
   * same time. Callers holding an appointment lock must invoke this after locking the appointment.
   */
  public void ensureSingleInProgress(Long dentistId, @Nullable Long excludedId) {
    appointmentRepository.lockUserById(dentistId);
    if (appointmentRepository.existsInProgressByDentist(dentistId, excludedId)) {
      throw new InvalidStatusTransitionException("El odontólogo ya tiene un turno en curso");
    }
  }

  private static boolean overlapsAny(
      AppointmentInterval requested, List<AppointmentInterval> reserved) {
    return reserved.stream().anyMatch(requested::overlaps);
  }
}
