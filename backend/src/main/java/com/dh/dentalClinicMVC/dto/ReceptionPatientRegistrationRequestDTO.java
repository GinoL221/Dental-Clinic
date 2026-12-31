package com.dh.dentalClinicMVC.dto;

import com.dh.dentalClinicMVC.validation.Phone;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.util.Locale;
import org.jspecify.annotations.Nullable;

/** Only what reception types; role, id, password and admission date are decided by the server. */
public record ReceptionPatientRegistrationRequestDTO(
    @NotBlank(message = "El nombre es requerido")
        @Pattern(
            regexp = ReceptionText.TWO_LETTERS,
            message = "El nombre debe tener al menos 2 letras")
        @Size(max = 255, message = "El nombre no puede superar los 255 caracteres")
        String firstName,
    @NotBlank(message = "El apellido es requerido")
        @Pattern(
            regexp = ReceptionText.TWO_LETTERS,
            message = "El apellido debe tener al menos 2 letras")
        @Size(max = 255, message = "El apellido no puede superar los 255 caracteres")
        String lastName,
    @NotNull(message = "El DNI (cardIdentity) es requerido")
        @Positive(message = "El DNI debe ser un número positivo")
        Integer cardIdentity,
    @NotBlank(message = "El email es requerido")
        @Email(message = "El email debe ser válido")
        @Size(max = 255, message = "El email no puede superar los 255 caracteres")
        String email,
    @NotBlank(message = Phone.MESSAGE) @Phone String phone,
    @Valid @Nullable AddressRequestDTO address) {

  public ReceptionPatientRegistrationRequestDTO {
    firstName = ReceptionText.clean(firstName);
    lastName = ReceptionText.clean(lastName);
    // Lower case, so that the unique constraint also stops two variants sent at once.
    String cleanEmail = ReceptionText.clean(email);
    email = cleanEmail == null ? null : cleanEmail.toLowerCase(Locale.ROOT);
    // The phone is left as typed: the validators decide what counts as blank.
  }

  /** Keeps personal data out of any log that prints the request. */
  @Override
  public String toString() {
    return "ReceptionPatientRegistrationRequestDTO";
  }
}
