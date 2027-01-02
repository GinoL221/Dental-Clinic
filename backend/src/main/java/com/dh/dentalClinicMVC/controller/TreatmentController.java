package com.dh.dentalClinicMVC.controller;

import com.dh.dentalClinicMVC.dto.TreatmentRequestDTO;
import com.dh.dentalClinicMVC.dto.TreatmentResponseDTO;
import com.dh.dentalClinicMVC.dto.TreatmentUpdateDTO;
import com.dh.dentalClinicMVC.exception.ErrorResponse;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import com.dh.dentalClinicMVC.service.ITreatmentService;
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
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/treatments")
@PreAuthorize("hasRole('ADMIN')")
@Tag(
    name = "Prestaciones",
    description = "Catálogo de prestaciones y profesionales habilitados (solo administración)")
public class TreatmentController {

  private final ITreatmentService treatmentService;

  public TreatmentController(ITreatmentService treatmentService) {
    this.treatmentService = treatmentService;
  }

  @Operation(summary = "Lista todas las prestaciones, incluidas las desactivadas")
  @GetMapping
  public ResponseEntity<List<TreatmentResponseDTO>> findAll() {
    return ResponseEntity.ok(treatmentService.findAll());
  }

  @Operation(summary = "Crea una prestación activa")
  @ApiResponse(
      responseCode = "404",
      description = "Especialidad no encontrada",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "409",
      description = "Nombre repetido en la especialidad",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "201", description = "Registro creado")
  @PostMapping
  public ResponseEntity<TreatmentResponseDTO> save(@Valid @RequestBody TreatmentRequestDTO request)
      throws ResourceNotFoundException {
    return ResponseEntity.status(HttpStatus.CREATED).body(treatmentService.save(request));
  }

  @Operation(summary = "Actualiza, desactiva o reactiva una prestación")
  @ApiResponse(
      responseCode = "404",
      description = "Prestación no encontrada",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "409",
      description = "Nombre repetido en la especialidad",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "200", description = "Datos actualizados")
  @PutMapping("/{id}")
  public ResponseEntity<TreatmentResponseDTO> update(
      @PathVariable Long id, @Valid @RequestBody TreatmentUpdateDTO request)
      throws ResourceNotFoundException {
    return ResponseEntity.ok(treatmentService.update(id, request));
  }

  @Operation(summary = "Habilita a un odontólogo para una prestación")
  @ApiResponse(
      responseCode = "404",
      description = "Prestación u odontólogo no encontrados",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "409",
      description = "El odontólogo no tiene la especialidad",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "204", description = "Profesional habilitado")
  @PutMapping("/{id}/dentists/{dentistId}")
  public ResponseEntity<Void> enableDentist(@PathVariable Long id, @PathVariable Long dentistId)
      throws ResourceNotFoundException {
    treatmentService.enableDentist(id, dentistId);
    return ResponseEntity.noContent().build();
  }

  @Operation(summary = "Deshabilita a un odontólogo para una prestación")
  @ApiResponse(
      responseCode = "404",
      description = "Prestación u odontólogo no encontrados",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "204", description = "Profesional deshabilitado")
  @DeleteMapping("/{id}/dentists/{dentistId}")
  public ResponseEntity<Void> disableDentist(@PathVariable Long id, @PathVariable Long dentistId)
      throws ResourceNotFoundException {
    treatmentService.disableDentist(id, dentistId);
    return ResponseEntity.noContent().build();
  }
}
