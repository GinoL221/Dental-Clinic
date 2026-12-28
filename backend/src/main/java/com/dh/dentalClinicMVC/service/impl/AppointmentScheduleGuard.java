package com.dh.dentalClinicMVC.service.impl;

import com.dh.dentalClinicMVC.entity.Appointment;
import com.dh.dentalClinicMVC.exception.DuplicateResourceException;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import jakarta.persistence.EntityManager;
import java.time.LocalTime;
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
   * Locks both participants and rejects a start that overlaps one of their active appointments.
   *
   * <p>The business-hours check is repeated here on purpose: schedule validation lets an unchanged
   * stored date and time through, but reserving that slot again, for instance after changing the
   * dentist or patient, requires a start within hours.
   */
  public void reserve(
      Long dentistId,
      Long patientId,
      AppointmentScheduleValidator.ValidatedSchedule schedule,
      @Nullable Long excludedId) {
    AppointmentScheduleValidator.requireStartWithinHours(schedule.time());
    LongStream.of(dentistId, patientId).sorted().forEach(appointmentRepository::lockUserById);

    if (overlapsAny(
        schedule.time(),
        appointmentRepository.findActiveTimesByDentist(dentistId, schedule.date(), excludedId))) {
      throw new DuplicateResourceException("El odontólogo ya tiene un turno en esa fecha y hora");
    }
    if (overlapsAny(
        schedule.time(),
        appointmentRepository.findActiveTimesByPatient(patientId, schedule.date(), excludedId))) {
      throw new DuplicateResourceException("El paciente ya tiene un turno en ese horario");
    }
  }

  private static boolean overlapsAny(LocalTime start, List<LocalTime> reserved) {
    return reserved.stream().anyMatch(other -> AppointmentScheduleValidator.overlaps(start, other));
  }
}
