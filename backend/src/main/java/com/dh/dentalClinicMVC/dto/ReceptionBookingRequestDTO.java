package com.dh.dentalClinicMVC.dto;

import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import java.time.LocalTime;
import org.jspecify.annotations.Nullable;

/** A booking the patient asked reception for. */
public record ReceptionBookingRequestDTO(
    @NotNull(message = "La prestación es requerida") Long treatmentId,
    @NotNull(message = "El odontólogo es requerido") Long dentistId,
    @NotNull(message = "La fecha es requerida") LocalDate date,
    @NotNull(message = "La hora es requerida") LocalTime time,
    @NotNull(message = "Indicá si lo pidió por teléfono o en el mostrador") DeskChannel channel,
    @Nullable Boolean lateNoticeGiven) {

  public enum DeskChannel {
    PHONE,
    COUNTER
  }
}
