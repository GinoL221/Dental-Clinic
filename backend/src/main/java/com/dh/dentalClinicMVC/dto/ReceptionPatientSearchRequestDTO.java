package com.dh.dentalClinicMVC.dto;

import jakarta.validation.constraints.Positive;
import org.jspecify.annotations.Nullable;

/** Either the exact DNI, or both a first and a last name. */
public record ReceptionPatientSearchRequestDTO(
    @Positive(message = "El DNI debe ser un número positivo") @Nullable Integer cardIdentity,
    @Nullable String firstName,
    @Nullable String lastName) {

  public ReceptionPatientSearchRequestDTO {
    firstName = ReceptionText.clean(firstName);
    lastName = ReceptionText.clean(lastName);
  }

  /** Keeps personal data out of any log that prints the request. */
  @Override
  public String toString() {
    return "ReceptionPatientSearchRequestDTO";
  }
}
