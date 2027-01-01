package com.dh.dentalClinicMVC.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.configuration.DemoModePolicy;
import com.dh.dentalClinicMVC.dto.AppointmentDTO;
import com.dh.dentalClinicMVC.entity.Appointment;
import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.exception.InvalidStatusTransitionException;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import com.dh.dentalClinicMVC.exception.StalePrincipalException;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;

/**
 * Unit tests for {@link AppointmentServiceImpl#cancelOwn(String, Long)} with a pinned {@link
 * ClinicClock}.
 */
class AppointmentCancelOwnServiceTest {

  private static final String PATIENT_EMAIL = "patient@cancel.test";
  private static final long PATIENT_ID = 10L;
  private static final long OTHER_PATIENT_ID = 20L;
  private static final long APPOINTMENT_ID = 100L;
  private static final LocalDate MONDAY = LocalDate.of(2027, 3, 1);

  @Test
  void atLeastSixtyMinutesBeforeTheStartCancelsAndSaves() throws Exception {
    for (LocalDateTime clinicNow :
        new LocalDateTime[] {MONDAY.atTime(8, 59, 59), MONDAY.atTime(9, 0, 0)}) {
      IAppointmentRepository appointments = mock(IAppointmentRepository.class);
      AppointmentScheduleGuard guard = mock(AppointmentScheduleGuard.class);
      Appointment appointment =
          appointment(PATIENT_ID, MONDAY, LocalTime.of(10, 0), AppointmentStatus.SCHEDULED);
      when(guard.lockAppointment(APPOINTMENT_ID)).thenReturn(Optional.of(appointment));
      when(appointments.save(appointment)).thenReturn(appointment);

      AppointmentServiceImpl service =
          serviceAt(clinicNow.toInstant(ZoneOffset.ofHours(-3)), appointments, guard, true);

      AppointmentDTO result = service.cancelOwn(PATIENT_EMAIL, APPOINTMENT_ID);
      assertEquals("CANCELLED", result.getStatus());
      assertEquals(AppointmentStatus.CANCELLED, appointment.getStatus());
      verify(appointments).save(appointment);
    }
  }

  @Test
  void lessThanSixtyMinutesBeforeTheStartRejectsWithoutSavingAndNamesTheClinic() {
    for (LocalDateTime clinicNow :
        new LocalDateTime[] {
          MONDAY.atTime(9, 0, 0, 1_000_000), MONDAY.atTime(9, 0, 1), MONDAY.atTime(9, 59, 59)
        }) {
      IAppointmentRepository appointments = mock(IAppointmentRepository.class);
      AppointmentScheduleGuard guard = mock(AppointmentScheduleGuard.class);
      Appointment appointment =
          appointment(PATIENT_ID, MONDAY, LocalTime.of(10, 0), AppointmentStatus.SCHEDULED);
      when(guard.lockAppointment(APPOINTMENT_ID)).thenReturn(Optional.of(appointment));

      AppointmentServiceImpl service =
          serviceAt(clinicNow.toInstant(ZoneOffset.ofHours(-3)), appointments, guard, true);

      InvalidStatusTransitionException rejection =
          assertThrows(
              InvalidStatusTransitionException.class,
              () -> service.cancelOwn(PATIENT_EMAIL, APPOINTMENT_ID));
      assertEquals(
          "Falta menos de una hora para el turno: ya no podés cancelarlo desde la web."
              + " Comunicate con la clínica.",
          rejection.getMessage());
      assertEquals(AppointmentStatus.SCHEDULED, appointment.getStatus());
      verify(appointments, never()).save(any());
    }
  }

  @Test
  void exactStartEqualityAndOneSecondPastRejectWithoutSaving() {
    for (LocalDateTime clinicNow :
        new LocalDateTime[] {MONDAY.atTime(10, 0, 0), MONDAY.atTime(10, 0, 1)}) {
      IAppointmentRepository appointments = mock(IAppointmentRepository.class);
      AppointmentScheduleGuard guard = mock(AppointmentScheduleGuard.class);
      Appointment appointment =
          appointment(PATIENT_ID, MONDAY, LocalTime.of(10, 0), AppointmentStatus.SCHEDULED);
      when(guard.lockAppointment(APPOINTMENT_ID)).thenReturn(Optional.of(appointment));

      AppointmentServiceImpl service =
          serviceAt(clinicNow.toInstant(ZoneOffset.ofHours(-3)), appointments, guard, true);

      assertThrows(
          InvalidStatusTransitionException.class,
          () -> service.cancelOwn(PATIENT_EMAIL, APPOINTMENT_ID));
      assertEquals(AppointmentStatus.SCHEDULED, appointment.getStatus());
      verify(appointments, never()).save(any());
    }
  }

  @Test
  void clinicTimeUtcBoundaryUsesBuenosAiresNotUtc() throws Exception {
    // 19:00:00Z is 16:00:00 in Buenos Aires -> exactly 60 minutes before 17:00.
    IAppointmentRepository appointments1 = mock(IAppointmentRepository.class);
    AppointmentScheduleGuard guard1 = mock(AppointmentScheduleGuard.class);
    Appointment validAt160000 =
        appointment(PATIENT_ID, MONDAY, LocalTime.of(17, 0), AppointmentStatus.SCHEDULED);
    when(guard1.lockAppointment(APPOINTMENT_ID)).thenReturn(Optional.of(validAt160000));
    when(appointments1.save(validAt160000)).thenReturn(validAt160000);

    AppointmentDTO cancelled =
        serviceAt(Instant.parse("2027-03-01T19:00:00Z"), appointments1, guard1, true)
            .cancelOwn(PATIENT_EMAIL, APPOINTMENT_ID);
    assertEquals("CANCELLED", cancelled.getStatus());
    verify(appointments1).save(validAt160000);

    // 20:00:00Z is 17:00:00 in Buenos Aires -> exact equality at 17:00 is rejected.
    IAppointmentRepository appointments2 = mock(IAppointmentRepository.class);
    AppointmentScheduleGuard guard2 = mock(AppointmentScheduleGuard.class);
    Appointment exactAt170000 =
        appointment(PATIENT_ID, MONDAY, LocalTime.of(17, 0), AppointmentStatus.SCHEDULED);
    when(guard2.lockAppointment(APPOINTMENT_ID)).thenReturn(Optional.of(exactAt170000));

    AppointmentServiceImpl serviceAt2000 =
        serviceAt(Instant.parse("2027-03-01T20:00:00Z"), appointments2, guard2, true);
    assertThrows(
        InvalidStatusTransitionException.class,
        () -> serviceAt2000.cancelOwn(PATIENT_EMAIL, APPOINTMENT_ID));
    verify(appointments2, never()).save(any());

    // 2027-03-02T01:00:00Z is Monday 22:00 BA / Tuesday 01:00 UTC:
    // Tuesday 08:00 cancels, Monday 22:00 is rejected.
    Instant mondayNight = Instant.parse("2027-03-02T01:00:00Z");

    IAppointmentRepository appointmentsTuesday = mock(IAppointmentRepository.class);
    AppointmentScheduleGuard guardTuesday = mock(AppointmentScheduleGuard.class);
    Appointment tuesdayMorning =
        appointment(
            PATIENT_ID, MONDAY.plusDays(1), LocalTime.of(8, 0), AppointmentStatus.SCHEDULED);
    when(guardTuesday.lockAppointment(APPOINTMENT_ID)).thenReturn(Optional.of(tuesdayMorning));
    when(appointmentsTuesday.save(tuesdayMorning)).thenReturn(tuesdayMorning);

    AppointmentDTO tuesdayResult =
        serviceAt(mondayNight, appointmentsTuesday, guardTuesday, true)
            .cancelOwn(PATIENT_EMAIL, APPOINTMENT_ID);
    assertEquals("CANCELLED", tuesdayResult.getStatus());

    IAppointmentRepository appointmentsMonday = mock(IAppointmentRepository.class);
    AppointmentScheduleGuard guardMonday = mock(AppointmentScheduleGuard.class);
    Appointment mondayLate =
        appointment(PATIENT_ID, MONDAY, LocalTime.of(22, 0), AppointmentStatus.SCHEDULED);
    when(guardMonday.lockAppointment(APPOINTMENT_ID)).thenReturn(Optional.of(mondayLate));

    AppointmentServiceImpl serviceMondayNight =
        serviceAt(mondayNight, appointmentsMonday, guardMonday, true);
    assertThrows(
        InvalidStatusTransitionException.class,
        () -> serviceMondayNight.cancelOwn(PATIENT_EMAIL, APPOINTMENT_ID));
    verify(appointmentsMonday, never()).save(any());
  }

  @Test
  void nonScheduledStatusesRejectWithoutSaving() {
    for (AppointmentStatus status :
        new AppointmentStatus[] {
          AppointmentStatus.IN_PROGRESS, AppointmentStatus.COMPLETED, AppointmentStatus.CANCELLED
        }) {
      IAppointmentRepository appointments = mock(IAppointmentRepository.class);
      AppointmentScheduleGuard guard = mock(AppointmentScheduleGuard.class);
      Appointment appointment =
          appointment(PATIENT_ID, MONDAY.plusDays(1), LocalTime.of(10, 0), status);
      when(guard.lockAppointment(APPOINTMENT_ID)).thenReturn(Optional.of(appointment));

      AppointmentServiceImpl service =
          serviceAt(
              MONDAY.atTime(9, 0).toInstant(ZoneOffset.ofHours(-3)), appointments, guard, true);

      assertThrows(
          InvalidStatusTransitionException.class,
          () -> service.cancelOwn(PATIENT_EMAIL, APPOINTMENT_ID));
      assertEquals(status, appointment.getStatus());
      verify(appointments, never()).save(any());
    }
  }

  @Test
  void foreignOrNullPatientAppointmentsAreForbiddenBeforeStatusOrDateChecks() {
    Appointment foreignCompletedPast =
        appointment(
            OTHER_PATIENT_ID, MONDAY.minusDays(5), LocalTime.of(9, 0), AppointmentStatus.COMPLETED);
    Appointment unowned =
        appointment(null, MONDAY.plusDays(1), LocalTime.of(9, 0), AppointmentStatus.SCHEDULED);

    for (Appointment target : new Appointment[] {foreignCompletedPast, unowned}) {
      IAppointmentRepository appointments = mock(IAppointmentRepository.class);
      AppointmentScheduleGuard guard = mock(AppointmentScheduleGuard.class);
      when(guard.lockAppointment(APPOINTMENT_ID)).thenReturn(Optional.of(target));

      AppointmentServiceImpl service =
          serviceAt(
              MONDAY.atTime(9, 0).toInstant(ZoneOffset.ofHours(-3)), appointments, guard, true);

      assertThrows(
          AccessDeniedException.class, () -> service.cancelOwn(PATIENT_EMAIL, APPOINTMENT_ID));
      verify(appointments, never()).save(any());
    }
  }

  @Test
  void stalePrincipalThrowsUnauthorizedWithoutLockingAppointment() {
    IAppointmentRepository appointments = mock(IAppointmentRepository.class);
    AppointmentScheduleGuard guard = mock(AppointmentScheduleGuard.class);

    AppointmentServiceImpl service =
        serviceAt(
            MONDAY.atTime(9, 0).toInstant(ZoneOffset.ofHours(-3)), appointments, guard, false);

    assertThrows(
        StalePrincipalException.class, () -> service.cancelOwn(PATIENT_EMAIL, APPOINTMENT_ID));
    verifyNoInteractions(guard);
    verify(appointments, never()).save(any());
  }

  @Test
  void missingAppointmentThrowsResourceNotFoundWithoutSaving() {
    IAppointmentRepository appointments = mock(IAppointmentRepository.class);
    AppointmentScheduleGuard guard = mock(AppointmentScheduleGuard.class);
    when(guard.lockAppointment(APPOINTMENT_ID)).thenReturn(Optional.empty());

    AppointmentServiceImpl service =
        serviceAt(MONDAY.atTime(9, 0).toInstant(ZoneOffset.ofHours(-3)), appointments, guard, true);

    assertThrows(
        ResourceNotFoundException.class, () -> service.cancelOwn(PATIENT_EMAIL, APPOINTMENT_ID));
    verify(appointments, never()).save(any());
  }

  private static AppointmentServiceImpl serviceAt(
      Instant instant,
      IAppointmentRepository appointments,
      AppointmentScheduleGuard guard,
      boolean patientExists) {
    IPatientRepository patients = mock(IPatientRepository.class);
    if (patientExists) {
      Patient caller = new Patient();
      caller.setId(PATIENT_ID);
      caller.setEmail(PATIENT_EMAIL);
      when(patients.findByEmail(PATIENT_EMAIL)).thenReturn(Optional.of(caller));
    } else {
      when(patients.findByEmail(PATIENT_EMAIL)).thenReturn(Optional.empty());
    }

    ClinicClock clock = new ClinicClock(Clock.fixed(instant, ZoneOffset.UTC));
    return new AppointmentServiceImpl(
        appointments,
        mock(IDentistRepository.class),
        patients,
        mock(AppointmentSearchQuery.class),
        new AppointmentScheduleValidator(clock),
        guard,
        clock,
        DemoModePolicy.disabled(),
        mock(AppointmentEventRecorder.class));
  }

  private static Appointment appointment(
      Long patientId, LocalDate date, LocalTime time, AppointmentStatus status) {
    Dentist dentist = new Dentist();
    dentist.setId(1L);

    Appointment appointment = new Appointment();
    appointment.setId(APPOINTMENT_ID);
    appointment.setDentist(dentist);
    if (patientId != null) {
      Patient owner = new Patient();
      owner.setId(patientId);
      appointment.setPatient(owner);
    }
    appointment.setDate(date);
    appointment.setTime(time);
    appointment.setDescription("checkup");
    appointment.setStatus(status);
    return appointment;
  }
}
