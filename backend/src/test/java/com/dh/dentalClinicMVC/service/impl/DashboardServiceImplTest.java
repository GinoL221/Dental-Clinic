package com.dh.dentalClinicMVC.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.when;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.dto.DashboardSnapshotDTO;
import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.service.IDashboardService;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class DashboardServiceImplTest {

  private static final ClinicClock FIXED_FRIDAY_CLOCK =
      new ClinicClock(Clock.fixed(Instant.parse("2026-12-25T15:00:00Z"), ZoneOffset.UTC));

  @Mock private IAppointmentRepository appointmentRepository;
  @Mock private IDentistRepository dentistRepository;
  @Mock private IPatientRepository patientRepository;

  private DashboardServiceImpl service;

  @BeforeEach
  void setUp() {
    service =
        new DashboardServiceImpl(
            appointmentRepository, dentistRepository, patientRepository, FIXED_FRIDAY_CLOCK);
  }

  // ---- getAppointmentsByStatus() ----

  @Test
  void shouldZeroFillMissingStatusesInEnumOrderWhenOnlyOneStatusHasActivity() {
    when(appointmentRepository.countGroupedByStatus(null, null, null))
        .thenReturn(List.<Object[]>of(new Object[] {AppointmentStatus.SCHEDULED, 5L}));

    List<DashboardSnapshotDTO.StatusCountDTO> result = service.getAppointmentsByStatus();

    assertEquals(4, result.size());
    assertEquals("SCHEDULED", result.get(0).getStatus());
    assertEquals(5L, result.get(0).getCount());
    assertEquals("IN_PROGRESS", result.get(1).getStatus());
    assertEquals(0L, result.get(1).getCount());
    assertEquals("COMPLETED", result.get(2).getStatus());
    assertEquals(0L, result.get(2).getCount());
    assertEquals("CANCELLED", result.get(3).getStatus());
    assertEquals(0L, result.get(3).getCount());
  }

  @Test
  void shouldReturnAllFourStatusesAtZeroWhenNoAppointmentsMatch() {
    when(appointmentRepository.countGroupedByStatus(null, null, null)).thenReturn(List.of());

    List<DashboardSnapshotDTO.StatusCountDTO> result = service.getAppointmentsByStatus();

    assertEquals(4, result.size());
    result.forEach(entry -> assertEquals(0L, entry.getCount()));
  }

  // ---- getAppointmentsByDentist() ----

  @Test
  void shouldReturnAllActiveDentistsWhenEightHaveActivityAndNoOverflowOccurs() {
    List<Object[]> rows = new ArrayList<>();
    for (int i = 1; i <= 8; i++) {
      rows.add(new Object[] {(long) i, "Dentist " + String.format("%02d", i), (long) (30 - i)});
    }
    when(appointmentRepository.countGroupedByDentist(null, null, null)).thenReturn(rows);

    List<DashboardSnapshotDTO.DentistCountDTO> result = service.getAppointmentsByDentist();

    assertEquals(8, result.size());
    assertEquals("Dentist 01", result.get(0).getDentistName());
    assertEquals(29L, result.get(0).getCount());
    assertEquals("Dentist 08", result.get(7).getDentistName());
    assertEquals(22L, result.get(7).getCount());
  }

  @Test
  void shouldCapAtTop10AndAggregateOverflowIntoOtrosWhen14DentistsAreActive() {
    List<Object[]> rows = new ArrayList<>();
    for (int i = 1; i <= 14; i++) {
      rows.add(new Object[] {(long) i, "Dentist " + String.format("%02d", i), (long) (30 - i)});
    }
    when(appointmentRepository.countGroupedByDentist(null, null, null)).thenReturn(rows);

    List<DashboardSnapshotDTO.DentistCountDTO> result = service.getAppointmentsByDentist();

    assertEquals(11, result.size());
    assertEquals("Dentist 01", result.get(0).getDentistName());
    assertEquals("Dentist 10", result.get(9).getDentistName());
    assertEquals("Otros", result.get(10).getDentistName());
    assertEquals(null, result.get(10).getDentistId());

    long expectedOverflow = 0L;
    for (int i = 11; i <= 14; i++) {
      expectedOverflow += 30 - i;
    }
    assertEquals(expectedOverflow, result.get(10).getCount());

    long totalFromRows = rows.stream().mapToLong(row -> (Long) row[2]).sum();
    long totalFromBreakdown =
        result.stream().mapToLong(DashboardSnapshotDTO.DentistCountDTO::getCount).sum();
    assertEquals(totalFromRows, totalFromBreakdown);
  }

  @Test
  void shouldBreakTiedCountsByNameAscending() {
    when(appointmentRepository.countGroupedByDentist(null, null, null))
        .thenReturn(
            List.of(new Object[] {2L, "Beatriz Ruiz", 5L}, new Object[] {1L, "Ana Gomez", 5L}));

    List<DashboardSnapshotDTO.DentistCountDTO> result = service.getAppointmentsByDentist();

    assertEquals(2, result.size());
    assertEquals("Ana Gomez", result.get(0).getDentistName());
    assertEquals("Beatriz Ruiz", result.get(1).getDentistName());
  }

  @Test
  void shouldReturnEmptyDentistBreakdownWhenNoAppointmentsMatch() {
    when(appointmentRepository.countGroupedByDentist(null, null, null)).thenReturn(List.of());

    List<DashboardSnapshotDTO.DentistCountDTO> result = service.getAppointmentsByDentist();

    assertEquals(0, result.size());
  }

  // ---- 1.4 SAFETY NET: characterization test for getAppointmentsByMonth() ----
  // Pins CURRENT behavior. Must pass UNMODIFIED against today's implementation —
  // this is the byte-equivalence guard that slice 2's refactor must not break.

  @Test
  void shouldPreserveCurrentMonthlyDefaultOutputAndCallOrder() {
    LocalDate currentDate = LocalDate.now();
    List<String> expectedMonths = new ArrayList<>();
    List<LocalDate[]> expectedRanges = new ArrayList<>();

    for (int i = 5; i >= 0; i--) {
      LocalDate monthDate = currentDate.minusMonths(i);
      String monthName =
          monthDate.getMonth().getDisplayName(TextStyle.SHORT, Locale.forLanguageTag("es"));
      LocalDate firstDay = monthDate.withDayOfMonth(1);
      LocalDate lastDay = monthDate.withDayOfMonth(monthDate.lengthOfMonth());

      expectedMonths.add(monthName + " " + monthDate.getYear());
      expectedRanges.add(new LocalDate[] {firstDay, lastDay});
    }

    for (int idx = 0; idx < expectedRanges.size(); idx++) {
      LocalDate[] range = expectedRanges.get(idx);
      when(appointmentRepository.countByDateBetween(range[0], range[1])).thenReturn((long) idx);
    }

    Map<String, Object> result = service.getAppointmentsByMonth();

    assertEquals(expectedMonths, result.get("months"));
    assertEquals(List.of(0L, 1L, 2L, 3L, 4L, 5L), result.get("appointmentCounts"));

    InOrder inOrder = Mockito.inOrder(appointmentRepository);
    for (LocalDate[] range : expectedRanges) {
      inOrder.verify(appointmentRepository).countByDateBetween(range[0], range[1]);
    }
  }

  // ---- getDashboardStatistics() ----

  @Test
  void shouldSeparateActiveAndCancelledCountsForClinicToday() {
    LocalDate today = FIXED_FRIDAY_CLOCK.now().toLocalDate();
    when(appointmentRepository.countFiltered(null, null, 3L)).thenReturn(12L);
    when(dentistRepository.count()).thenReturn(2L);
    when(patientRepository.count()).thenReturn(9L);
    when(appointmentRepository.countActiveFiltered(today, today, 3L)).thenReturn(4L);
    when(appointmentRepository.countByStatusFiltered(today, today, 3L, AppointmentStatus.CANCELLED))
        .thenReturn(1L);

    Map<String, Object> stats = service.getDashboardStatistics(null, null, 3L);

    assertEquals(12L, stats.get("totalAppointments"));
    assertEquals(4L, stats.get("todayAppointments"));
    assertEquals(1L, stats.get("todayCancelledAppointments"));
    assertEquals(today.toString(), stats.get("lastUpdated"));
  }

  // ---- getUpcomingAppointments() ----

  @Test
  void shouldIncludeDentistIdInUpcomingAppointmentsMap() {
    LocalDate today = FIXED_FRIDAY_CLOCK.now().toLocalDate();
    Object[] row =
        new Object[] {
          42L,
          LocalTime.of(9, 30),
          "Ana Lopez",
          "Maria Gomez",
          today,
          AppointmentStatus.IN_PROGRESS,
          7L
        };
    when(appointmentRepository.findUpcomingAppointmentsFiltered(today, null, null))
        .thenReturn(List.<Object[]>of(row));

    Map<String, Object> result = service.getUpcomingAppointments(null, null, null);
    @SuppressWarnings("unchecked")
    List<Map<String, String>> list = (List<Map<String, String>>) result.get("upcomingAppointments");

    assertEquals(1, list.size());
    assertEquals("42", list.get(0).get("id"));
    assertEquals("7", list.get(0).get("dentistId"));
    assertEquals("IN_PROGRESS", list.get(0).get("status"));
  }

  // ---- getDailyLoad() ----

  @Test
  void shouldReturnSevenWeekdaysSkippingWeekendByDefaultAndZeroFill() {
    LocalDate start = LocalDate.of(2026, 12, 25); // Friday
    LocalDate end = LocalDate.of(2027, 1, 4); // Monday (7th weekday)
    when(appointmentRepository.countGroupedByDateActive(start, end, null))
        .thenReturn(
            List.<Object[]>of(
                new Object[] {LocalDate.of(2026, 12, 25), 5L},
                new Object[] {LocalDate.of(2026, 12, 29), 3L}));

    IDashboardService.DailyLoadWindow window = service.getDailyLoad(null, null, null);

    assertEquals(false, window.capped());
    assertEquals(7, window.days().size());
    assertEquals("2026-12-25", window.days().get(0).getDate());
    assertEquals(5L, window.days().get(0).getCount());
    assertEquals("2026-12-28", window.days().get(1).getDate());
    assertEquals(0L, window.days().get(1).getCount());
    assertEquals("2026-12-29", window.days().get(2).getDate());
    assertEquals(3L, window.days().get(2).getCount());
    assertEquals("2027-01-04", window.days().get(6).getDate());
  }

  @Test
  void shouldReturnSevenWeekdaysForwardWhenOnlyFromIsProvided() {
    LocalDate from = LocalDate.of(2026, 12, 28); // Monday
    LocalDate end = LocalDate.of(2027, 1, 5); // Tuesday (7th weekday)
    when(appointmentRepository.countGroupedByDateActive(from, end, 2L)).thenReturn(List.of());

    IDashboardService.DailyLoadWindow window = service.getDailyLoad(from, null, 2L);

    assertEquals(false, window.capped());
    assertEquals(7, window.days().size());
    assertEquals("2026-12-28", window.days().get(0).getDate());
    assertEquals("2027-01-05", window.days().get(6).getDate());
  }

  @Test
  void shouldReturnSevenWeekdaysEndingAtToInAscendingOrderWhenOnlyToIsProvided() {
    LocalDate to = LocalDate.of(2027, 1, 5); // Tuesday
    LocalDate start = LocalDate.of(2026, 12, 28); // Monday (7th weekday back)
    when(appointmentRepository.countGroupedByDateActive(start, to, null)).thenReturn(List.of());

    IDashboardService.DailyLoadWindow window = service.getDailyLoad(null, to, null);

    assertEquals(false, window.capped());
    assertEquals(7, window.days().size());
    assertEquals("2026-12-28", window.days().get(0).getDate());
    assertEquals("2027-01-05", window.days().get(6).getDate());
  }

  @Test
  void shouldCapDailyLoadAtFourteenWeekdaysWhenRangeIsLonger() {
    LocalDate from = LocalDate.of(2026, 12, 1); // Tuesday
    LocalDate to = LocalDate.of(2026, 12, 31); // 23 weekdays
    LocalDate cappedEnd = LocalDate.of(2026, 12, 18); // 14th weekday
    when(appointmentRepository.countGroupedByDateActive(from, cappedEnd, null))
        .thenReturn(List.of());

    IDashboardService.DailyLoadWindow window = service.getDailyLoad(from, to, null);

    assertEquals(true, window.capped());
    assertEquals(14, window.days().size());
    assertEquals("2026-12-01", window.days().get(0).getDate());
    assertEquals("2026-12-18", window.days().get(13).getDate());
  }

  @Test
  void shouldReturnEmptyDailyLoadWithoutQueryingWhenRangeIsWeekendOnly() {
    LocalDate saturday = LocalDate.of(2026, 12, 26);
    LocalDate sunday = LocalDate.of(2026, 12, 27);

    IDashboardService.DailyLoadWindow window = service.getDailyLoad(saturday, sunday, null);

    assertEquals(false, window.capped());
    assertEquals(0, window.days().size());
    Mockito.verifyNoInteractions(appointmentRepository);
  }

  // ---- getInProgressByDentist() ----

  @Test
  void shouldMapInProgressAppointmentsPerDentist() {
    when(appointmentRepository.findActiveInProgressDetails(7L))
        .thenReturn(
            List.<Object[]>of(
                new Object[] {
                  11L, 7L, "Lucia Martinez", LocalDate.of(2026, 12, 25), LocalTime.of(9, 30)
                }));

    List<DashboardSnapshotDTO.InProgressDentistDTO> list = service.getInProgressByDentist(7L);

    assertEquals(1, list.size());
    assertEquals(11L, list.get(0).getAppointmentId());
    assertEquals(7L, list.get(0).getDentistId());
    assertEquals("Lucia Martinez", list.get(0).getPatientName());
    assertEquals("2026-12-25", list.get(0).getDate());
    assertEquals("09:30", list.get(0).getTime());
  }
}
