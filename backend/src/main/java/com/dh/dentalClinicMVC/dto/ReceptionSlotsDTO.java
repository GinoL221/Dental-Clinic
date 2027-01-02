package com.dh.dentalClinicMVC.dto;

import com.fasterxml.jackson.annotation.JsonFormat;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

/** The first free starts found. Nothing is held until the booking is confirmed. */
public record ReceptionSlotsDTO(
    int durationMinutes, LocalDate searchedUntil, List<Option> options) {

  /** {@code lateNotice}: so close that afterwards only administration may change it. */
  public record Option(
      LocalDate date,
      @JsonFormat(pattern = "HH:mm") LocalTime time,
      boolean lateNotice,
      List<TreatmentResponseDTO.DentistRef> dentists) {}
}
