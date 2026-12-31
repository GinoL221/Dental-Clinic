package com.dh.dentalClinicMVC.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.*;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class AddressRequestDTO {

  @NotBlank(message = "La calle es requerida")
  @Size(max = 255, message = "La calle no puede superar los 255 caracteres")
  private String street;

  @NotNull(message = "El número es requerido")
  @Positive(message = "El número debe ser positivo")
  private Integer number;

  @NotBlank(message = "La localidad es requerida")
  @Size(max = 255, message = "La localidad no puede superar los 255 caracteres")
  private String location;

  @NotBlank(message = "La provincia es requerida")
  @Size(max = 255, message = "La provincia no puede superar los 255 caracteres")
  private String province;
}
