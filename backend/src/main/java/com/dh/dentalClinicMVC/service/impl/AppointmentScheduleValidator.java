package com.dh.dentalClinicMVC.service.impl;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.entity.Appointment;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import org.springframework.stereotype.Component;

@Component
public final class AppointmentScheduleValidator {

  public static final Duration APPOINTMENT_DURATION = Duration.ofMinutes(30);
  public static final LocalTime FIRST_START = LocalTime.of(8, 0);
  public static final LocalTime LAST_START = LocalTime.of(17, 30);

  public record ValidatedSchedule(LocalDate date, LocalTime time) {}

  private final ClinicClock clinicClock;

  public AppointmentScheduleValidator(ClinicClock clinicClock) {
    this.clinicClock = clinicClock;
  }

  /** Two same-day appointments overlap when their starts are less than one duration apart. */
  public static boolean overlaps(LocalTime first, LocalTime second) {
    return Duration.between(first, second).abs().compareTo(APPOINTMENT_DURATION) < 0;
  }

  /** A new reservation starts within business hours, on the grid that availability offers. */
  public static void requireReservableStart(LocalTime time) {
    if (time.isBefore(FIRST_START) || time.isAfter(LAST_START)) {
      throw new IllegalArgumentException(
          "La hora debe estar entre " + FIRST_START + " y " + LAST_START);
    }
    if (Duration.between(FIRST_START, time).toSeconds() % APPOINTMENT_DURATION.toSeconds() != 0) {
      throw new IllegalArgumentException(
          "Los turnos empiezan en punto o y media, por ejemplo 10:00 o 10:30");
    }
  }

  public static boolean isWeekend(LocalDate date) {
    return date.getDayOfWeek() == DayOfWeek.SATURDAY || date.getDayOfWeek() == DayOfWeek.SUNDAY;
  }

  /** Whether the request repeats the stored date and time, whatever rules they predate. */
  public static boolean keepsSchedule(String dateStr, String timeStr, Appointment existing) {
    return existing.getDate().toString().equals(dateStr)
        && DateTimeFormatter.ofPattern("HH:mm").format(existing.getTime()).equals(timeStr);
  }

  public ValidatedSchedule validateSchedule(String dateStr, String timeStr, Appointment existing) {
    DateTimeFormatter dateFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd");
    LocalDate date;
    try {
      date = LocalDate.parse(dateStr, dateFormatter);
    } catch (DateTimeParseException e) {
      throw new IllegalArgumentException("Fecha inválida: " + dateStr);
    }

    LocalDateTime now = clinicClock.now();
    LocalDate today = now.toLocalDate();
    if (date.isBefore(today)) {
      throw new IllegalArgumentException("La fecha no puede ser anterior a hoy");
    }

    if (isWeekend(date)) {
      throw new IllegalArgumentException("Solo se pueden programar citas de lunes a viernes");
    }

    DateTimeFormatter timeFormatter = DateTimeFormatter.ofPattern("HH:mm");
    LocalTime time;
    try {
      time = LocalTime.parse(timeStr, timeFormatter);
    } catch (DateTimeParseException e) {
      throw new IllegalArgumentException("Hora inválida: " + timeStr);
    }

    // A stored schedule that is kept unchanged stays editable, even if it predates current rules.
    boolean keepsSchedule =
        existing != null && existing.getDate().equals(date) && existing.getTime().equals(time);
    if (!keepsSchedule) {
      requireReservableStart(time);
      if (date.equals(today) && time.isBefore(now.toLocalTime())) {
        throw new IllegalArgumentException("La hora seleccionada ya pasó");
      }
    }

    return new ValidatedSchedule(date, time);
  }
}
