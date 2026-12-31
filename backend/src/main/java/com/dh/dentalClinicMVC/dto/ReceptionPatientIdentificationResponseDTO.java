package com.dh.dentalClinicMVC.dto;

import org.jspecify.annotations.Nullable;

/** A patient whose identity matched. The phone is null when none is stored. */
public record ReceptionPatientIdentificationResponseDTO(
    Long id, String firstName, String lastName, String maskedCardIdentity, @Nullable String phone) {

  @Override
  public String toString() {
    return "ReceptionPatientIdentificationResponseDTO[id=" + id + "]";
  }
}
