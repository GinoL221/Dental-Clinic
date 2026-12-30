package com.dh.dentalClinicMVC.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Only what an administrator chooses; role, id and password are decided by the server. */
public record ReceptionistRequestDTO(
    @NotBlank(message = "El nombre es requerido")
        @Size(min = 2, message = "El nombre debe tener al menos 2 caracteres")
        @Size(max = 255, message = "El nombre no puede superar los 255 caracteres")
        String firstName,
    @NotBlank(message = "El apellido es requerido")
        @Size(min = 2, message = "El apellido debe tener al menos 2 caracteres")
        @Size(max = 255, message = "El apellido no puede superar los 255 caracteres")
        String lastName,
    @NotBlank(message = "El email es requerido")
        @Email(message = "El email debe ser válido")
        @Size(max = 255, message = "El email no puede superar los 255 caracteres")
        String email) {}
