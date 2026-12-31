package com.dh.dentalClinicMVC.entity;

import java.time.Duration;
import java.time.LocalTime;

/** The part of a day an appointment occupies: from its start, for its stored duration. */
public record AppointmentInterval(LocalTime start, int durationMinutes) {

  /** Adjacent intervals do not overlap. */
  public boolean overlaps(AppointmentInterval other) {
    return startNano() < other.endNano() && other.startNano() < endNano();
  }

  private long startNano() {
    return start.toNanoOfDay();
  }

  // Numeric on purpose: LocalTime.plus would wrap a late historical row past midnight.
  private long endNano() {
    return startNano() + Duration.ofMinutes(durationMinutes).toNanos();
  }
}
