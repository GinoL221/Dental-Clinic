package com.dh.dentalClinicMVC.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.jspecify.annotations.Nullable;

/** A new treatment. It starts active. */
public record TreatmentRequestDTO(
    @NotBlank(message = "El nombre de la prestación no puede estar vacío")
        @Size(max = 100, message = "El nombre de la prestación admite hasta 100 caracteres")
        String name,
    @NotNull(message = "La especialidad es obligatoria") Long specialtyId,
    @NotEmpty(message = "Indicá al menos una duración") List<Integer> durations,
    @NotNull(message = "Indicá si admite reserva directa") Boolean directBooking) {

  public TreatmentRequestDTO(
      @Nullable String name,
      @Nullable Long specialtyId,
      @Nullable List<Integer> durations,
      @Nullable Boolean directBooking) {
    this.name = ReceptionText.clean(name);
    this.specialtyId = specialtyId;
    this.durations = durations;
    this.directBooking = directBooking;
  }
}
