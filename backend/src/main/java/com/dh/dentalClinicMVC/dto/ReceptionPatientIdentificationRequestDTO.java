package com.dh.dentalClinicMVC.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

/** What the caller says to prove who they are. The email format is not checked on purpose. */
public record ReceptionPatientIdentificationRequestDTO(
    @NotBlank(message = "El nombre es requerido")
        @Size(max = 255, message = "El nombre no puede superar los 255 caracteres")
        String firstName,
    @NotBlank(message = "El apellido es requerido")
        @Size(max = 255, message = "El apellido no puede superar los 255 caracteres")
        String lastName,
    @NotNull(message = "El DNI (cardIdentity) es requerido")
        @Positive(message = "El DNI debe ser un número positivo")
        Integer cardIdentity,
    @NotBlank(message = "El email es requerido")
        @Size(max = 255, message = "El email no puede superar los 255 caracteres")
        String email) {

  public ReceptionPatientIdentificationRequestDTO {
    firstName = ReceptionText.clean(firstName);
    lastName = ReceptionText.clean(lastName);
    email = ReceptionText.clean(email);
  }

  /** Keeps personal data out of any log that prints the request. */
  @Override
  public String toString() {
    return "ReceptionPatientIdentificationRequestDTO";
  }
}
