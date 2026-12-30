package com.dh.dentalClinicMVC.controller;

import com.dh.dentalClinicMVC.dto.ReceptionistRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionistResponseDTO;
import com.dh.dentalClinicMVC.exception.ErrorResponse;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import com.dh.dentalClinicMVC.service.IReceptionistService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/receptionists")
@Tag(name = "Recepción", description = "Alta y consulta de cuentas de recepción")
public class ReceptionistController {

  private final IReceptionistService receptionistService;

  public ReceptionistController(IReceptionistService receptionistService) {
    this.receptionistService = receptionistService;
  }

  @Operation(summary = "Lista las cuentas de recepción")
  @GetMapping
  @PreAuthorize("hasRole('ADMIN')")
  public List<ReceptionistResponseDTO> findAll() {
    return receptionistService.findAll();
  }

  @Operation(summary = "Crea una cuenta de recepción con contraseña temporal")
  @ApiResponse(responseCode = "201", description = "Cuenta creada")
  @ApiResponse(
      responseCode = "409",
      description = "Email ya registrado",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @PostMapping
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<ReceptionistResponseDTO> create(
      @Valid @RequestBody ReceptionistRequestDTO request) {
    return ResponseEntity.status(HttpStatus.CREATED).body(receptionistService.create(request));
  }

  @Operation(
      summary = "Genera una contraseña temporal nueva",
      description = "La contraseña anterior deja de servir y se cierran las sesiones abiertas.")
  @ApiResponse(responseCode = "200", description = "Contraseña temporal, visible solo aquí")
  @ApiResponse(
      responseCode = "404",
      description = "No es una cuenta de recepción",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "409",
      description = "La cuenta cambió durante la operación",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @PostMapping("/{id}/temporary-password")
  @PreAuthorize("hasRole('ADMIN')")
  public ReceptionistResponseDTO resetPassword(@PathVariable Long id)
      throws ResourceNotFoundException {
    return receptionistService.resetPassword(id);
  }
}
