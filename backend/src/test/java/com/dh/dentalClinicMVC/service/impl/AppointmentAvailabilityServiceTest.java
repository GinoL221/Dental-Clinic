package com.dh.dentalClinicMVC.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.CALLS_REAL_METHODS;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/** Pins "now" to check the past-start boundary on the current day. */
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

  private static List<String> startsAt(LocalDateTime now, LocalDate date) throws Exception {
    IDentistRepository dentists = mock(IDentistRepository.class);
    IPatientRepository patients = mock(IPatientRepository.class);
    Patient patient = new Patient();
    patient.setId(2L);
    when(dentists.existsById(1L)).thenReturn(true);
    when(patients.findByEmail("patient@test.com")).thenReturn(Optional.of(patient));
    AppointmentServiceImpl service =
        new AppointmentServiceImpl(
            mock(IAppointmentRepository.class),
            dentists,
            patients,
            mock(AppointmentSearchQuery.class),
            new AppointmentScheduleValidator(),
            mock(AppointmentScheduleGuard.class));

    try (var clock = mockStatic(LocalDateTime.class, CALLS_REAL_METHODS)) {
      clock.when(LocalDateTime::now).thenReturn(now);
      return service.findAvailableStarts("patient@test.com", 1L, date);
    }
  }
}
