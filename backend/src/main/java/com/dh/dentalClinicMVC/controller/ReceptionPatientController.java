package com.dh.dentalClinicMVC.controller;

import com.dh.dentalClinicMVC.dto.ReceptionPatientIdentificationRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientIdentificationResponseDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientRegistrationRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientRegistrationResponseDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientSearchRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientSearchResponseDTO;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.exception.ErrorResponse;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import com.dh.dentalClinicMVC.service.IReceptionPatientService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** POST only: personal data travels in bodies, never in URLs. */
@RestController
@RequestMapping("/reception/patients")
@PreAuthorize("hasAnyRole('RECEPTIONIST','ADMIN')")
@Tag(name = "Recepción: pacientes", description = "Búsqueda, identificación y alta de pacientes")
public class ReceptionPatientController {

  private final IReceptionPatientService receptionPatientService;

  public ReceptionPatientController(IReceptionPatientService receptionPatientService) {
    this.receptionPatientService = receptionPatientService;
  }

  @Operation(summary = "Busca por DNI exacto o por nombre y apellido (hasta 10 resultados)")
  @ApiResponse(responseCode = "200", description = "Coincidencias con el DNI parcialmente oculto")
  @ApiResponse(
      responseCode = "429",
      description = "Demasiados intentos de la cuenta; ver Retry-After",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @PostMapping("/search")
  public ResponseEntity<ReceptionPatientSearchResponseDTO> search(
      @Valid @RequestBody ReceptionPatientSearchRequestDTO request) {
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(receptionPatientService.search(request));
  }

  @Operation(summary = "Confirma la identidad de quien llama con nombre, DNI y correo")
  @ApiResponse(responseCode = "200", description = "Los datos coinciden")
  @ApiResponse(
      responseCode = "404",
      description = "Algo no coincide, sin decir qué",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "429",
      description = "Demasiados intentos de la cuenta; ver Retry-After",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @PostMapping("/identify")
  public ResponseEntity<ReceptionPatientIdentificationResponseDTO> identify(
      @Valid @RequestBody ReceptionPatientIdentificationRequestDTO request,
      @AuthenticationPrincipal User account)
      throws ResourceNotFoundException {
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(receptionPatientService.identify(request, account.getId()));
  }

  @Operation(summary = "Registra un paciente con contraseña temporal")
  @ApiResponse(responseCode = "201", description = "Paciente creado; contraseña visible solo aquí")
  @ApiResponse(
      responseCode = "409",
      description = "DNI o email ya usados, sin decir cuál",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @PostMapping
  public ResponseEntity<ReceptionPatientRegistrationResponseDTO> register(
      @Valid @RequestBody ReceptionPatientRegistrationRequestDTO request) {
    return ResponseEntity.status(HttpStatus.CREATED)
        .cacheControl(CacheControl.noStore())
        .body(receptionPatientService.register(request));
  }
}
