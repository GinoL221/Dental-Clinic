package com.dh.dentalClinicMVC.entity;

import java.time.LocalDate;
import java.time.LocalTime;
import org.jspecify.annotations.Nullable;

/** An active appointment, reduced to whose time it takes and when. */
public record BusyInterval(
    Long dentistId,
    @Nullable Long patientId,
    LocalDate date,
    LocalTime time,
    int durationMinutes) {}
