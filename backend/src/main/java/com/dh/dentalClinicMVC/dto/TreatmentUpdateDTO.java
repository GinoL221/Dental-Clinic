package com.dh.dentalClinicMVC.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.jspecify.annotations.Nullable;

/** The editable part of a treatment. Its specialty cannot change. */
public record TreatmentUpdateDTO(
    @NotBlank(message = "El nombre de la prestación no puede estar vacío")
        @Size(max = 100, message = "El nombre de la prestación admite hasta 100 caracteres")
        String name,
    @NotEmpty(message = "Indicá al menos una duración") List<Integer> durations,
    @NotNull(message = "Indicá si admite reserva directa") Boolean directBooking,
    @NotNull(message = "Indicá si la prestación está activa") Boolean active) {

  public TreatmentUpdateDTO(
      @Nullable String name,
      @Nullable List<Integer> durations,
      @Nullable Boolean directBooking,
      @Nullable Boolean active) {
    this.name = ReceptionText.clean(name);
    this.durations = durations;
    this.directBooking = directBooking;
    this.active = active;
  }
}
