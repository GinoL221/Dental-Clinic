package com.dh.dentalClinicMVC.service.impl;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.entity.Appointment;
import com.dh.dentalClinicMVC.entity.AppointmentInterval;
import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.Treatment;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import com.dh.dentalClinicMVC.exception.StalePrincipalException;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.repository.ITreatmentRepository;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Objects;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AppointmentAvailabilityQuery {
  private final IAppointmentRepository appointments;
  private final IDentistRepository dentists;
  private final IPatientRepository patients;
  private final ITreatmentRepository treatments;
  private final AppointmentScheduleGuard guard;
  private final ClinicClock clock;

  public AppointmentAvailabilityQuery(
      IAppointmentRepository appointments,
      IDentistRepository dentists,
      IPatientRepository patients,
      ITreatmentRepository treatments,
      AppointmentScheduleGuard guard,
      ClinicClock clock) {
    this.appointments = appointments;
    this.dentists = dentists;
    this.patients = patients;
    this.treatments = treatments;
    this.guard = guard;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public List<String> find(
      Authentication auth,
      Role role,
      @Nullable Long dentistId,
      @Nullable Long patientId,
      LocalDate date,
      @Nullable Long treatmentId,
      @Nullable Integer requestedDuration,
      @Nullable Long appointmentId)
      throws ResourceNotFoundException {
    Appointment appointment = null;
    Dentist actor = null;
    if (role == Role.DENTIST) {
      actor = dentists.findByEmail(auth.getName()).orElseThrow(StalePrincipalException::new);
      dentistId = actor.getId();
    } else if (role == Role.PATIENT) {
      patientId =
          patients.findByEmail(auth.getName()).orElseThrow(StalePrincipalException::new).getId();
    }
    if (appointmentId != null) {
      if (role == Role.PATIENT)
        throw new AccessDeniedException("No tienes permisos para realizar esta acción");
      appointment =
          appointments
              .findById(appointmentId)
              .orElseThrow(
                  () ->
                      new ResourceNotFoundException(
                          "No se encontró el turno con id: " + appointmentId));
      if (actor != null && !Objects.equals(actor.getId(), appointment.getDentist().getId()))
        throw new AccessDeniedException("No tienes permisos para realizar esta acción");
      if (patientId == null && appointment.getPatient() != null)
        patientId = appointment.getPatient().getId();
    }
    if (treatmentId == null && appointmentId == null)
      throw new IllegalArgumentException(
          "Elegí una prestación o un turno para consultar horarios.");
    if (dentistId == null)
      throw new IllegalArgumentException("Los parámetros 'dentistId' y 'date' son obligatorios");
    if (!dentists.existsById(dentistId))
      throw new ResourceNotFoundException("Dentista no encontrado con ID: " + dentistId);
    Long oldId =
        appointment == null || appointment.getTreatment() == null
            ? null
            : appointment.getTreatment().getId();
    boolean sameChoice =
        appointment != null
            && (treatmentId == null || Objects.equals(treatmentId, oldId))
            && (requestedDuration == null || requestedDuration == appointment.getDurationMinutes());
    int duration;
    if (sameChoice) {
      duration = appointment.getDurationMinutes();
      if (!Objects.equals(dentistId, appointment.getDentist().getId()) && oldId != null)
        guard.requireEnabled(appointment.getTreatment(), dentistId);
    } else {
      if (treatmentId == null)
        throw new IllegalArgumentException("Elegí una prestación para cambiar la duración.");
      Treatment treatment =
          treatments
              .findById(treatmentId)
              .orElseThrow(
                  () ->
                      new ResourceNotFoundException(
                          "Prestación no encontrada con id: " + treatmentId));
      duration = guard.validateTreatment(treatment, dentistId, role, requestedDuration);
    }
    var now = clock.now();
    if (date.isBefore(now.toLocalDate()) || AppointmentScheduleValidator.isWeekend(date))
      return List.of();
    var intervals =
        Stream.concat(
                appointments.findActiveIntervalsByDentist(dentistId, date, appointmentId).stream(),
                patientId == null
                    ? Stream.empty()
                    : appointments
                        .findActiveIntervalsByPatient(patientId, date, appointmentId)
                        .stream())
            .toList();
    int minutes = duration;
    return Stream.iterate(
            AppointmentScheduleValidator.FIRST_START,
            t -> !t.isAfter(AppointmentScheduleValidator.latestStart(minutes)),
            t -> t.plus(AppointmentScheduleValidator.SLOT_STEP))
        .filter(t -> !date.atTime(t).isBefore(now))
        .filter(t -> intervals.stream().noneMatch(new AppointmentInterval(t, minutes)::overlaps))
        .map(t -> t.format(DateTimeFormatter.ofPattern("HH:mm")))
        .toList();
  }
}
