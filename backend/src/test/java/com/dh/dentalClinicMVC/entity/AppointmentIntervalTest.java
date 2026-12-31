package com.dh.dentalClinicMVC.entity;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.LocalTime;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class AppointmentIntervalTest {

  @ParameterizedTest
  @CsvSource({
    // Adjacent intervals do not overlap.
    "10:00, 90, 11:30, 30, false",
    "10:00, 90, 09:30, 30, false",
    "10:00, 45, 10:45, 30, false",
    // One minute inside either edge does.
    "10:00, 90, 11:29, 30, true",
    "10:00, 90, 09:31, 30, true",
    "10:00, 45, 10:30, 30, true",
    // Containment and identical starts.
    "10:00, 90, 10:30, 30, true",
    "10:00, 30, 10:00, 30, true",
    // A late historical row must not wrap past midnight.
    "23:45, 30, 23:50, 30, true",
    "23:45, 90, 08:00, 30, false",
    "23:00, 90, 23:30, 30, true",
    // The column is TIME(6), so a historical start can carry fractions of a second.
    "10:00:00.500, 30, 10:30, 30, true",
    "10:00, 30, 10:30:00.500, 30, false",
  })
  void overlapsInBothDirections(
      LocalTime firstStart,
      int firstMinutes,
      LocalTime secondStart,
      int secondMinutes,
      boolean expected) {
    AppointmentInterval first = new AppointmentInterval(firstStart, firstMinutes);
    AppointmentInterval second = new AppointmentInterval(secondStart, secondMinutes);

    assertEquals(expected, first.overlaps(second));
    assertEquals(expected, second.overlaps(first));
  }
}
