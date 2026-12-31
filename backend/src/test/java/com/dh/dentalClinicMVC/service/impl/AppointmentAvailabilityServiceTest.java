package com.dh.dentalClinicMVC.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.Treatment;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.repository.ITreatmentRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.Authentication;

/** Pins the instant to check the past-start boundary on the clinic's current day. */
class AppointmentAvailabilityServiceTest {

  private static final LocalDate MONDAY = LocalDate.of(2027, 3, 1);
  private static final List<String> FULL_DAY =
      List.of(
          "08:00", "08:15", "08:30", "08:45", "09:00", "09:15", "09:30", "09:45", "10:00", "10:15",
          "10:30", "10:45", "11:00", "11:15", "11:30", "11:45", "12:00", "12:15", "12:30", "12:45",
          "13:00", "13:15", "13:30", "13:45", "14:00", "14:15", "14:30", "14:45", "15:00", "15:15",
          "15:30", "15:45", "16:00", "16:15", "16:30", "16:45", "17:00", "17:15", "17:30");

  @Test
  void aStartAtTheCurrentInstantIsStillOffered() throws Exception {
    assertEquals(
        List.of("16:30", "16:45", "17:00", "17:15", "17:30"),
        startsAt(MONDAY.atTime(16, 30), MONDAY));
  }

  @Test
  void aStartThatJustPassedIsNotOffered() throws Exception {
    assertEquals(
        List.of("16:45", "17:00", "17:15", "17:30"), startsAt(MONDAY.atTime(16, 30, 1), MONDAY));
  }

  @Test
  void afterTheLastStartTodayIsEmpty() throws Exception {
    assertEquals(List.of(), startsAt(MONDAY.atTime(17, 31), MONDAY));
  }

  @Test
  void theTimeOfDayDoesNotTrimALaterDay() throws Exception {
    assertEquals(FULL_DAY, startsAt(MONDAY.atTime(17, 31), MONDAY.plusDays(1)));
  }

  @Test
  void theShiftIsTrimmedByClinicTimeNotByUtc() throws Exception {
    // 19:30Z is 16:30 in Buenos Aires.
    assertEquals(
        List.of("16:30", "16:45", "17:00", "17:15", "17:30"),
        startsAt(Instant.parse("2027-03-01T19:30:00Z"), MONDAY));
  }

  @Test
  void theClinicDayOutlastsTheUtcDay() throws Exception {
    // Already Tuesday in UTC, still Monday 22:00 in the clinic: Monday is over, not Tuesday.
    Instant mondayNight = Instant.parse("2027-03-02T01:00:00Z");

    assertEquals(List.of(), startsAt(mondayNight, MONDAY));
    assertEquals(FULL_DAY, startsAt(mondayNight, MONDAY.plusDays(1)));
  }

  private static List<String> startsAt(LocalDateTime clinicNow, LocalDate date) throws Exception {
    // Buenos Aires is UTC-03:00 all year.
    return startsAt(clinicNow.toInstant(ZoneOffset.ofHours(-3)), date);
  }

  private static List<String> startsAt(Instant instant, LocalDate date) throws Exception {
    IDentistRepository dentists = mock(IDentistRepository.class);
    IPatientRepository patients = mock(IPatientRepository.class);
    Patient patient = new Patient();
    patient.setId(2L);
    when(dentists.existsById(1L)).thenReturn(true);
    when(patients.findByEmail("patient@test.com")).thenReturn(Optional.of(patient));
    ITreatmentRepository treatments = mock(ITreatmentRepository.class);
    Treatment treatment = new Treatment();
    when(treatments.findById(3L)).thenReturn(Optional.of(treatment));
    AppointmentScheduleGuard guard = mock(AppointmentScheduleGuard.class);
    when(guard.validateTreatment(treatment, 1L, Role.PATIENT, null)).thenReturn(30);
    Authentication auth = mock(Authentication.class);
    when(auth.getName()).thenReturn("patient@test.com");
    ClinicClock clock = new ClinicClock(Clock.fixed(instant, ZoneOffset.UTC));
    AppointmentAvailabilityQuery query =
        new AppointmentAvailabilityQuery(
            mock(IAppointmentRepository.class), dentists, patients, treatments, guard, clock);

    return query.find(auth, Role.PATIENT, 1L, null, date, 3L, null, null);
  }
}
