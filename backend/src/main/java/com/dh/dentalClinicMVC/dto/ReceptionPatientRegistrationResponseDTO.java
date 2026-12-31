package com.dh.dentalClinicMVC.dto;

/** The new patient and the temporary password, which is shown only here. */
public record ReceptionPatientRegistrationResponseDTO(
    Long id,
    String firstName,
    String lastName,
    String email,
    String maskedCardIdentity,
    String temporaryPassword) {

  /** Keeps the one-time password out of any log that prints the response. */
  @Override
  public String toString() {
    return "ReceptionPatientRegistrationResponseDTO[id=" + id + "]";
  }
}
