package com.dh.dentalClinicMVC.dto;

import com.fasterxml.jackson.annotation.JsonFormat;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import org.jspecify.annotations.Nullable;

/** Upcoming appointments of an identified patient, and how long the identification still serves. */
public record ReceptionPatientAppointmentsDTO(
    String firstName,
    String lastName,
    String maskedCardIdentity,
    @JsonFormat(pattern = "HH:mm") LocalTime identifiedUntil,
    long secondsLeft,
    List<Item> appointments) {

  @Override
  public String toString() {
    return "ReceptionPatientAppointmentsDTO[appointments=" + appointments.size() + "]";
  }

  // Two records are called Item: without a name one replaces the other in the API document.
  @Schema(name = "ReceptionPatientAppointmentItem")
  public record Item(
      Long id,
      LocalDate date,
      @JsonFormat(pattern = "HH:mm") LocalTime time,
      int durationMinutes,
      @Nullable String treatmentName,
      @Nullable String dentistFirstName,
      @Nullable String dentistLastName) {}
}
