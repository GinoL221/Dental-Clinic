package com.dh.dentalClinicMVC.configuration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import com.dh.dentalClinicMVC.entity.AppointmentInterval;
import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.dh.dentalClinicMVC.service.impl.AppointmentScheduleValidator;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.TemporalAdjusters;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

/** The demo dates move with the day of seeding, so every weekday is checked. */
class DevAppointmentFixturesTest {

  private static final LocalDate MONDAY = LocalDate.of(2027, 3, 1);

  @Test
  void weekendDatesMoveToTheNearestWorkingDayOnTheirSideOfToday() {
    LocalDate friday = MONDAY.plusDays(4);
    LocalDate saturday = MONDAY.plusDays(5);

    assertEquals(friday, DevAppointmentFixtures.dateFor(saturday, 0));
    assertEquals(friday, DevAppointmentFixtures.dateFor(saturday.plusDays(1), -1));
    assertEquals(MONDAY.plusDays(7), DevAppointmentFixtures.dateFor(friday, 2));
    assertEquals(MONDAY.plusDays(2), DevAppointmentFixtures.dateFor(MONDAY, 2));
  }

  @ParameterizedTest
  @EnumSource(DayOfWeek.class)
  void noDayOfSeedingMakesParticipantsOverlap(DayOfWeek day) {
    LocalDate today = MONDAY.with(TemporalAdjusters.nextOrSame(day));
    var rows = DevAppointmentFixtures.CATALOG;
    for (int i = 0; i < rows.size(); i++) {
      var first = rows.get(i);
      for (var second : rows.subList(i + 1, rows.size())) {
        if ((first.dentistKey().equals(second.dentistKey())
                || first.patientKey().equals(second.patientKey()))
            && first.status() != AppointmentStatus.CANCELLED
            && second.status() != AppointmentStatus.CANCELLED
            && DevAppointmentFixtures.dateFor(today, first.dayOffset())
                .equals(DevAppointmentFixtures.dateFor(today, second.dayOffset()))) {
          assertFalse(interval(first).overlaps(interval(second)), first + " / " + second);
        }
      }
      assertFalse(
          AppointmentScheduleValidator.isWeekend(
              DevAppointmentFixtures.dateFor(today, first.dayOffset())));
    }
  }

  private static AppointmentInterval interval(DevAppointmentFixtures.AppointmentFixture row) {
    return new AppointmentInterval(LocalTime.parse(row.time()), row.durationMinutes());
  }
}
