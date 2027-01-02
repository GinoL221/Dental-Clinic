package com.dh.dentalClinicMVC.controller;

import com.dh.dentalClinicMVC.dto.ReceptionBookingRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionSlotsDTO;
import com.dh.dentalClinicMVC.dto.ReceptionTreatmentDTO;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.exception.ErrorResponse;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import com.dh.dentalClinicMVC.service.IReceptionBookingService;
import com.dh.dentalClinicMVC.service.IReceptionBookingService.Period;
import com.dh.dentalClinicMVC.service.IReceptionBookingService.SlotSearch;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/reception")
@PreAuthorize("hasAnyRole('RECEPTIONIST','ADMIN')")
@Tag(name = "Recepción: reservas", description = "Reservas a pedido de un paciente identificado")
public class ReceptionBookingController {

  /** The id is enough: the screen reads the stored appointment back. */
  public record Booked(Long id) {}

  private final IReceptionBookingService bookingService;

  public ReceptionBookingController(IReceptionBookingService bookingService) {
    this.bookingService = bookingService;
  }

  @Operation(summary = "Prestaciones de reserva directa, con su duración y profesionales")
  @GetMapping("/treatments")
  public List<ReceptionTreatmentDTO> treatments() {
    return bookingService.treatments();
  }

  @Operation(
      summary = "Tres primeros horarios libres, con los profesionales disponibles",
      description =
          "Busca hasta 30 días desde la fecha indicada. MORNING empieza antes de las 13:00 y"
              + " AFTERNOON desde las 13:00. Para continuar, conservá from e indicá afterDate y after. Nada queda retenido.")
  @ApiResponse(
      responseCode = "403",
      description = "Identidad sin confirmar o vencida",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "200", description = "Hasta tres horarios libres")
  @ApiResponse(
      responseCode = "409",
      description =
          "La prestación no está habilitada, no es de reserva directa o tiene varias duraciones",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "404",
      description = "Prestación no encontrada",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @GetMapping("/patients/{patientId}/slots")
  public ResponseEntity<ReceptionSlotsDTO> slots(
      @PathVariable Long patientId,
      @RequestParam(required = false) @Nullable Long treatmentId,
      @RequestParam(required = false) @Nullable Long dentistId,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
          @Nullable LocalDate from,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.TIME)
          @Nullable LocalTime after,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
          @Nullable LocalDate afterDate,
      @RequestParam(required = false) @Nullable Period period,
      @AuthenticationPrincipal User account)
      throws ResourceNotFoundException {
    if (treatmentId == null) {
      throw new IllegalArgumentException("Elegí una prestación para consultar horarios.");
    }
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(
            bookingService.slots(
                account.getId(),
                patientId,
                new SlotSearch(treatmentId, dentistId, from, after, afterDate, period)));
  }

  @Operation(summary = "Reserva un turno a pedido de un paciente identificado")
  @ApiResponse(responseCode = "201", description = "Turno reservado")
  @ApiResponse(
      responseCode = "409",
      description =
          "Horario ocupado o prestación no disponible. Con fieldErrors.lateNoticeGiven, falta"
              + " avisar al paciente porque el turno empieza en menos de 60 minutos",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "404",
      description = "Odontólogo o prestación no encontrados",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @PostMapping("/patients/{patientId}/appointments")
  public ResponseEntity<Booked> book(
      @PathVariable Long patientId,
      @Valid @RequestBody ReceptionBookingRequestDTO request,
      @AuthenticationPrincipal User account)
      throws ResourceNotFoundException {
    return ResponseEntity.status(HttpStatus.CREATED)
        .cacheControl(CacheControl.noStore())
        .body(new Booked(bookingService.book(account.getId(), patientId, request)));
  }
}
