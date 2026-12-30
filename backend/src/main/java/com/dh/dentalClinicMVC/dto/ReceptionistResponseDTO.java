package com.dh.dentalClinicMVC.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import org.jspecify.annotations.Nullable;

/**
 * The temporary password is present only in the responses that create the account or reset its
 * password.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ReceptionistResponseDTO(
    Long id, String firstName, String lastName, String email, @Nullable String temporaryPassword) {

  /** Keeps the one-time password out of any log that prints the response. */
  @Override
  public String toString() {
    return "ReceptionistResponseDTO[id=" + id + "]";
  }
}
