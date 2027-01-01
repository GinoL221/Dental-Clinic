package com.dh.dentalClinicMVC.controller;

import com.dh.dentalClinicMVC.dto.ReceptionAgendaDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientAppointmentsDTO;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.exception.ErrorResponse;
import com.dh.dentalClinicMVC.service.IReceptionAgendaService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import org.jspecify.annotations.Nullable;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Read only: reception cannot change an appointment from here. */
@RestController
@RequestMapping("/reception")
@PreAuthorize("hasAnyRole('RECEPTIONIST','ADMIN')")
@Tag(name = "Recepción: agenda", description = "Agenda y próximos turnos, en solo lectura")
public class ReceptionAgendaController {

  private final IReceptionAgendaService agendaService;

  public ReceptionAgendaController(IReceptionAgendaService agendaService) {
    this.agendaService = agendaService;
  }

  @Operation(
      summary = "Agenda de hoy o de un día futuro",
      description = "Sin turnos cancelados, motivo de consulta ni datos de contacto.")
  @ApiResponse(responseCode = "200", description = "Turnos del día, ordenados por hora")
  @ApiResponse(
      responseCode = "400",
      description = "Fecha inválida o anterior a hoy",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @GetMapping("/agenda")
  public ResponseEntity<ReceptionAgendaDTO> agenda(
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
          @Nullable LocalDate date) {
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(agendaService.agenda(date));
  }

  @Operation(
      summary = "Próximos turnos de un paciente identificado",
      description =
          "Requiere haber confirmado su identidad con esta misma cuenta en los últimos 30 minutos.")
  @ApiResponse(responseCode = "200", description = "Turnos programados que todavía no empezaron")
  @ApiResponse(
      responseCode = "403",
      description = "Identidad sin confirmar o vencida; no distingue si el paciente existe",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @GetMapping("/patients/{patientId}/appointments")
  public ResponseEntity<ReceptionPatientAppointmentsDTO> upcoming(
      @PathVariable Long patientId, @AuthenticationPrincipal User account) {
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(agendaService.upcoming(account.getId(), patientId));
  }
}
