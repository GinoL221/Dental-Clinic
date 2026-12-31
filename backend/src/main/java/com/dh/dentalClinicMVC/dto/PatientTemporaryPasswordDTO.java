package com.dh.dentalClinicMVC.dto;

/** Credential returned only to the administrator who requested it. */
public record PatientTemporaryPasswordDTO(
    Long id, String firstName, String lastName, String email, String temporaryPassword) {
  @Override
  public String toString() {
    return "PatientTemporaryPasswordDTO[id=" + id + "]";
  }
}
