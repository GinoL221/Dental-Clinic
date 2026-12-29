package com.dh.dentalClinicMVC.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.configuration.DemoModePolicy;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/** Pins the instant to check the past-start boundary on the clinic's current day. */
class AppointmentAvailabilityServiceTest {

  private static final LocalDate MONDAY = LocalDate.of(2027, 3, 1);

  @Test
  void aStartAtTheCurrentInstantIsStillOffered() throws Exception {
    assertEquals(List.of("16:30", "17:00", "17:30"), startsAt(MONDAY.atTime(16, 30), MONDAY));
  }

  @Test
  void aStartThatJustPassedIsNotOffered() throws Exception {
    assertEquals(List.of("17:00", "17:30"), startsAt(MONDAY.atTime(16, 30, 1), MONDAY));
  }

  @Test
  void afterTheLastStartTodayIsEmpty() throws Exception {
    assertEquals(List.of(), startsAt(MONDAY.atTime(17, 31), MONDAY));
  }

  @Test
  void theTimeOfDayDoesNotTrimALaterDay() throws Exception {
    assertEquals(20, startsAt(MONDAY.atTime(17, 31), MONDAY.plusDays(1)).size());
  }

  @Test
  void theShiftIsTrimmedByClinicTimeNotByUtc() throws Exception {
    // 19:30Z is 16:30 in Buenos Aires.
    assertEquals(
        List.of("16:30", "17:00", "17:30"),
        startsAt(Instant.parse("2027-03-01T19:30:00Z"), MONDAY));
  }

  @Test
  void theClinicDayOutlastsTheUtcDay() throws Exception {
    // Already Tuesday in UTC, still Monday 22:00 in the clinic: Monday is over, not Tuesday.
    Instant mondayNight = Instant.parse("2027-03-02T01:00:00Z");

    assertEquals(List.of(), startsAt(mondayNight, MONDAY));
    assertEquals(20, startsAt(mondayNight, MONDAY.plusDays(1)).size());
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
    ClinicClock clock = new ClinicClock(Clock.fixed(instant, ZoneOffset.UTC));
    AppointmentServiceImpl service =
        new AppointmentServiceImpl(
            mock(IAppointmentRepository.class),
            dentists,
            patients,
            mock(AppointmentSearchQuery.class),
            new AppointmentScheduleValidator(clock),
            mock(AppointmentScheduleGuard.class),
            clock,
            DemoModePolicy.disabled());

    return service.findAvailableStarts("patient@test.com", 1L, date);
  }
}
