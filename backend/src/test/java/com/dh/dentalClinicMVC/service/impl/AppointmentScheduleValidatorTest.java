package com.dh.dentalClinicMVC.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.entity.Appointment;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class AppointmentScheduleValidatorTest {

  private static final LocalTime OPENING_TIME = LocalTime.of(8, 0);
  private static final LocalTime CLOSING_TIME = LocalTime.of(17, 30);

  /** A Monday; the default instant below is 12:00 that day in Buenos Aires. */
  private static final LocalDate TODAY = LocalDate.of(2027, 3, 1);

  private final AppointmentScheduleValidator validator = validatorAt("2027-03-01T15:00:00Z");

  @Test
  void acceptsWeekdayAtInclusiveBusinessHourBoundaries() {
    LocalDate date = TODAY.plusDays(1);

    assertEquals(OPENING_TIME, validator.validateSchedule(date.toString(), "08:00", null).time());
    assertEquals(CLOSING_TIME, validator.validateSchedule(date.toString(), "17:30", null).time());
  }

  @Test
  void rejectsInvalidDateWithExactMessage() {
    IllegalArgumentException exception =
        assertThrows(
            IllegalArgumentException.class,
            () -> validator.validateSchedule("invalid-date", "10:00", null));

    assertEquals("Fecha inválida: invalid-date", exception.getMessage());
  }

  @Test
  void rejectsInvalidTimeWithExactMessage() {
    LocalDate date = TODAY.plusDays(1);

    IllegalArgumentException exception =
        assertThrows(
            IllegalArgumentException.class,
            () -> validator.validateSchedule(date.toString(), "invalid-time", null));

    assertEquals("Hora inválida: invalid-time", exception.getMessage());
  }

  @Test
  void overlapsOnlyWhenStartsAreLessThanThirtyMinutesApart() {
    LocalTime start = LocalTime.of(10, 15);

    assertTrue(AppointmentScheduleValidator.overlaps(start, LocalTime.of(10, 0)));
    assertTrue(AppointmentScheduleValidator.overlaps(start, LocalTime.of(10, 44)));
    assertFalse(AppointmentScheduleValidator.overlaps(start, LocalTime.of(9, 45)));
    assertFalse(AppointmentScheduleValidator.overlaps(start, LocalTime.of(10, 45)));
  }

  @Test
  void rejectsPastDate() {
    assertValidationError(
        TODAY.minusDays(1).toString(), "10:00", null, "La fecha no puede ser anterior a hoy");
  }

  @Test
  void rejectsWeekend() {
    LocalDate weekend = TODAY.plusDays(5);

    assertValidationError(
        weekend.toString(), "10:00", null, "Solo se pueden programar citas de lunes a viernes");
  }

  @Test
  void rejectsTimesOutsideBusinessHours() {
    LocalDate date = TODAY.plusDays(1);

    assertValidationError(date.toString(), "07:59", null, "La hora debe estar entre 08:00 y 17:30");
    assertValidationError(date.toString(), "17:31", null, "La hora debe estar entre 08:00 y 17:30");
  }

  @Test
  void rejectsPastTimeTodayWhenCreatingAppointment() {
    assertValidationError(TODAY.toString(), "08:00", null, "La hora seleccionada ya pasó");
  }

  @Test
  void allowsUpdateToRetainExactPastDateAndTime() {
    Appointment existing = appointmentAt(TODAY, OPENING_TIME);
    AppointmentScheduleValidator.ValidatedSchedule schedule =
        validator.validateSchedule(TODAY.toString(), "08:00", existing);

    assertEquals(TODAY, schedule.date());
    assertEquals(OPENING_TIME, schedule.time());
  }

  @Test
  void rejectsUpdateWhenPastTimeDiffersFromExistingAppointment() {
    Appointment existing = appointmentAt(TODAY, LocalTime.of(8, 1));

    assertValidationError(TODAY.toString(), "08:00", existing, "La hora seleccionada ya pasó");
  }

  @Test
  void theCurrentStartIsAcceptedUntilTheClinicClockPassesIt() {
    // 19:30Z is 16:30 in Buenos Aires.
    assertEquals(
        LocalTime.of(16, 30),
        validatorAt("2027-03-01T19:30:00Z")
            .validateSchedule(TODAY.toString(), "16:30", null)
            .time());

    AppointmentScheduleValidator oneSecondLater = validatorAt("2027-03-01T19:30:01Z");
    IllegalArgumentException exception =
        assertThrows(
            IllegalArgumentException.class,
            () -> oneSecondLater.validateSchedule(TODAY.toString(), "16:30", null));
    assertEquals("La hora seleccionada ya pasó", exception.getMessage());
  }

  @Test
  void theClinicDayEndsAtClinicMidnight() {
    Appointment existing = appointmentAt(TODAY, OPENING_TIME);

    assertEquals(
        TODAY,
        validatorAt("2027-03-02T02:59:59Z")
            .validateSchedule(TODAY.toString(), "08:00", existing)
            .date());

    AppointmentScheduleValidator atMidnight = validatorAt("2027-03-02T03:00:00Z");
    IllegalArgumentException exception =
        assertThrows(
            IllegalArgumentException.class,
            () -> atMidnight.validateSchedule(TODAY.toString(), "08:00", existing));
    assertEquals("La fecha no puede ser anterior a hoy", exception.getMessage());
  }

  @Test
  void preservesNaturalNullDateFailure() {
    assertThrows(NullPointerException.class, () -> validator.validateSchedule(null, "10:00", null));
  }

  @Test
  void preservesNaturalNullTimeFailure() {
    LocalDate date = TODAY.plusDays(1);

    assertThrows(
        NullPointerException.class, () -> validator.validateSchedule(date.toString(), null, null));
  }

  private void assertValidationError(
      String date, String time, Appointment existing, String expectedMessage) {
    IllegalArgumentException exception =
        assertThrows(
            IllegalArgumentException.class, () -> validator.validateSchedule(date, time, existing));

    assertEquals(expectedMessage, exception.getMessage());
  }

  private static Appointment appointmentAt(LocalDate date, LocalTime time) {
    Appointment appointment = new Appointment();
    appointment.setDate(date);
    appointment.setTime(time);
    return appointment;
  }

  private static AppointmentScheduleValidator validatorAt(String instant) {
    return new AppointmentScheduleValidator(
        new ClinicClock(Clock.fixed(Instant.parse(instant), ZoneOffset.UTC)));
  }
}
