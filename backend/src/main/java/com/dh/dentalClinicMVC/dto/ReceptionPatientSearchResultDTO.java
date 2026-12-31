package com.dh.dentalClinicMVC.dto;

/** The least reception needs to tell two patients apart: no email, no bookings. */
public record ReceptionPatientSearchResultDTO(
    Long id, String firstName, String lastName, String maskedCardIdentity, boolean phoneMissing) {

  @Override
  public String toString() {
    return "ReceptionPatientSearchResultDTO[id=" + id + "]";
  }
}
