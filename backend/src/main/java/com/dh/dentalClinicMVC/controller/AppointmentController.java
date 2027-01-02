package com.dh.dentalClinicMVC.controller;

import com.dh.dentalClinicMVC.dto.AppointmentDTO;
import com.dh.dentalClinicMVC.dto.AppointmentRequestDTO;
import com.dh.dentalClinicMVC.dto.AppointmentRequestMapper;
import com.dh.dentalClinicMVC.dto.DentistResponseDTO;
import com.dh.dentalClinicMVC.dto.PatientResponseDTO;
import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.exception.ErrorResponse;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import com.dh.dentalClinicMVC.exception.StalePrincipalException;
import com.dh.dentalClinicMVC.security.AuthorizationUtils;
import com.dh.dentalClinicMVC.service.IAppointmentService;
import com.dh.dentalClinicMVC.service.IDentistService;
import com.dh.dentalClinicMVC.service.IPatientService;
import com.dh.dentalClinicMVC.service.impl.AppointmentAvailabilityQuery;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.SchemaProperty;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/appointments")
@Tag(name = "Turnos", description = "Gestión de turnos con filtros por rol del usuario autenticado")
public class AppointmentController {

  private static final Logger log = LoggerFactory.getLogger(AppointmentController.class);
  private static final int MAX_PAGE_SIZE = 100;
  private static final Pattern ISO_DAY_SHAPE = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");

  private final IAppointmentService appointmentService;
  private final IDentistService dentistService;
  private final IPatientService patientService;
  private final AppointmentAvailabilityQuery availabilityQuery;

  public AppointmentController(
      IAppointmentService appointmentService,
      IDentistService dentistService,
      IPatientService patientService,
      AppointmentAvailabilityQuery availabilityQuery) {
    this.appointmentService = appointmentService;
    this.dentistService = dentistService;
    this.patientService = patientService;
    this.availabilityQuery = availabilityQuery;
  }

  // Este endpoint guarda un turno
  @Operation(summary = "Registra un nuevo turno")
  @ApiResponse(
      responseCode = "409",
      description = "Horario superpuesto para el odontólogo o el paciente",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "201", description = "Registro creado")
  @ApiResponse(
      responseCode = "404",
      description = "Paciente, odontólogo o prestación no encontrados",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @PostMapping
  @PreAuthorize("hasAnyRole('ADMIN','DENTIST','PATIENT')")
  public ResponseEntity<AppointmentDTO> save(
      @Valid @RequestBody AppointmentRequestDTO dto, Authentication auth)
      throws ResourceNotFoundException {
    // Fix 1: PATIENT can only create appointments for themselves
    if (AuthorizationUtils.hasRole(auth, "ROLE_PATIENT")) {
      PatientResponseDTO patient =
          patientService.findByEmailAsDTO(auth.getName()).orElseThrow(StalePrincipalException::new);
      dto.setPatientId(patient.getId());
    }
    // DENTIST can only create appointments in their own schedule
    if (AuthorizationUtils.hasRole(auth, "ROLE_DENTIST")) {
      DentistResponseDTO dentist =
          dentistService.findByEmailAsDTO(auth.getName()).orElseThrow(StalePrincipalException::new);
      dto.setDentistId(dentist.getId());
    }

    AppointmentDTO mapped = AppointmentRequestMapper.toServiceDTO(dto, null);
    AppointmentDTO saved = appointmentService.save(mapped);
    return ResponseEntity.status(HttpStatus.CREATED).body(saved);
  }

  // Este endpoint consulta los inicios libres según el rol autenticado
  @Operation(
      summary = "Inicios libres de un odontólogo en una fecha",
      description =
          "Lista ordenada de horarios HH:mm. PATIENT consulta contra su propia agenda; DENTIST"
              + " queda acotado a su propia agenda y puede indicar patientId; ADMIN puede indicar"
              + " dentistId y opcionalmente patientId. Es informativa: la reserva vuelve a validar.")
  @ApiResponse(
      responseCode = "404",
      description = "Odontólogo no encontrado",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "200", description = "Horarios de inicio libres, HH:mm")
  @ApiResponse(
      responseCode = "409",
      description = "La prestación no está habilitada para esa reserva",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @GetMapping("/availability")
  @PreAuthorize("hasAnyRole('ADMIN','DENTIST','PATIENT')")
  public ResponseEntity<List<String>> availability(
      @RequestParam(required = false) @Nullable Long dentistId,
      @RequestParam(required = false) @Nullable String date,
      @RequestParam(required = false) @Nullable Long patientId,
      @RequestParam(required = false) @Nullable Long treatmentId,
      @RequestParam(required = false) @Nullable Integer durationMinutes,
      @RequestParam(required = false) @Nullable Long appointmentId,
      Authentication auth)
      throws ResourceNotFoundException {
    var authorities = auth.getAuthorities().stream().map(a -> a.getAuthority()).distinct().toList();
    if (authorities.size() != 1) {
      throw new com.dh.dentalClinicMVC.exception.InvalidPrincipalRoleException();
    }
    Role role =
        switch (authorities.get(0)) {
          case "ROLE_ADMIN" -> Role.ADMIN;
          case "ROLE_DENTIST" -> Role.DENTIST;
          case "ROLE_PATIENT" -> Role.PATIENT;
          default -> throw new com.dh.dentalClinicMVC.exception.InvalidPrincipalRoleException();
        };
    boolean isDentist = role == Role.DENTIST;

    if (date == null || (!isDentist && dentistId == null)) {
      throw new IllegalArgumentException("Los parámetros 'dentistId' y 'date' son obligatorios");
    }
    // ISO parsing checks the calendar but also takes signed years beyond four digits.
    if (!ISO_DAY_SHAPE.matcher(date).matches()) {
      throw new IllegalArgumentException("Fecha inválida: " + date);
    }
    LocalDate day;
    try {
      day = LocalDate.parse(date);
    } catch (DateTimeParseException e) {
      throw new IllegalArgumentException("Fecha inválida: " + date);
    }

    return ResponseEntity.ok(
        availabilityQuery.find(
            auth, role, dentistId, patientId, day, treatmentId, durationMinutes, appointmentId));
  }

  // Este endpoint busca un turno por ID
  @Operation(summary = "Obtiene un turno por ID (un odontólogo solo puede ver los suyos)")
  @ApiResponse(
      responseCode = "404",
      description = "Turno no encontrado",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "200", description = "Datos del registro")
  @GetMapping("/{id}")
  @PreAuthorize("hasAnyRole('ADMIN','DENTIST')")
  public ResponseEntity<AppointmentDTO> findById(@PathVariable Long id, Authentication auth)
      throws ResourceNotFoundException {
    Optional<AppointmentDTO> found = appointmentService.findById(id);

    if (found.isEmpty()) {
      throw new ResourceNotFoundException("Turno no encontrado con ID: " + id);
    }

    // Fix 5: DENTIST can only view their own appointments by ID
    if (AuthorizationUtils.hasRole(auth, "ROLE_DENTIST")) {
      DentistResponseDTO dentist =
          dentistService.findByEmailAsDTO(auth.getName()).orElseThrow(StalePrincipalException::new);
      if (!found.get().getDentistId().equals(dentist.getId())) {
        log.warn(
            "IDOR attempt: dentist {} requested appointment {} owned by dentist {}",
            dentist.getId(),
            id,
            found.get().getDentistId());
        throw new AccessDeniedException("No tienes permisos para realizar esta acción");
      }
    }

    return ResponseEntity.ok(found.get());
  }

  // Este endpoint actualiza un turno
  @Operation(summary = "Actualiza un turno (un odontólogo solo puede actualizar los suyos)")
  @ApiResponse(
      responseCode = "404",
      description = "Turno no encontrado",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "409",
      description =
          "Horario superpuesto, turno completado o cancelado, o cambio de reserva de un turno en"
              + " curso",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "200", description = "Datos actualizados")
  @PutMapping("/{id}")
  @PreAuthorize("hasAnyRole('ADMIN','DENTIST')")
  public ResponseEntity<AppointmentDTO> update(
      @PathVariable Long id, @Valid @RequestBody AppointmentRequestDTO dto, Authentication auth)
      throws ResourceNotFoundException {

    // Fix 3: DENTIST can only update their own appointments
    if (AuthorizationUtils.hasRole(auth, "ROLE_DENTIST")) {
      AppointmentDTO existing =
          appointmentService
              .findById(id)
              .orElseThrow(
                  () -> new ResourceNotFoundException("Turno no encontrado con ID: " + id));
      DentistResponseDTO dentist =
          dentistService.findByEmailAsDTO(auth.getName()).orElseThrow(StalePrincipalException::new);
      if (!Objects.equals(existing.getDentistId(), dentist.getId())) {
        throw new AccessDeniedException("No tienes permisos para realizar esta acción");
      }
      if (!Objects.equals(existing.getDentistId(), dto.getDentistId())) {
        log.warn(
            "Reassignment attempt: dentist {} tried to reassign appointment {} from dentist {} to dentist {}",
            dentist.getId(),
            id,
            existing.getDentistId(),
            dto.getDentistId());
        throw new AccessDeniedException("No tienes permisos para realizar esta acción");
      }
    }

    AppointmentDTO mapped = AppointmentRequestMapper.toServiceDTO(dto, id);
    AppointmentDTO updated = appointmentService.update(mapped);
    return ResponseEntity.ok(updated);
  }

  // Este endpoint elimina un turno
  @Operation(summary = "Elimina un turno por ID")
  @ApiResponse(
      responseCode = "404",
      description = "Turno no encontrado",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "204", description = "Eliminado, sin contenido")
  @DeleteMapping("/{id}")
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<Void> delete(@PathVariable Long id) throws ResourceNotFoundException {
    appointmentService.delete(id);
    return ResponseEntity.noContent().build();
  }

  // Este endpoint consulta todos los turnos (filtrado por rol del usuario autenticado)
  @Operation(summary = "Lista los turnos visibles según el rol del usuario")
  @GetMapping
  @PreAuthorize("hasAnyRole('ADMIN','DENTIST','PATIENT')")
  public ResponseEntity<List<AppointmentDTO>> findAll(Authentication auth) {
    if (auth == null) {
      // Defensive: @PreAuthorize above makes an unauthenticated request
      // unreachable here (the filter chain answers 401 first), but if the
      // principal is ever missing, route through the ErrorResponse contract.
      throw new StalePrincipalException();
    }
    // Identity comes only from the Authentication abstraction (name +
    // authorities via AuthorizationUtils). Works identically for JWT logins
    // (the User principal's getUsername() is its email and getAuthorities()
    // carries ROLE_<role>) and for tests (@WithMockUser authorities).
    return ResponseEntity.ok(
        appointmentService.findAllForCurrentUser(auth.getName(), currentRole(auth)));
  }

  /**
   * Derives the caller's role from the Authentication authorities. Role stays in the service
   * signature (findAllForCurrentUser); it is never read from the principal instance.
   */
  private Role currentRole(Authentication auth) {
    if (AuthorizationUtils.hasRole(auth, "ROLE_ADMIN")) {
      return Role.ADMIN;
    }
    return AuthorizationUtils.hasRole(auth, "ROLE_DENTIST") ? Role.DENTIST : Role.PATIENT;
  }

  @Operation(summary = "Busca turnos con filtros y paginación")
  @GetMapping("/search")
  @PreAuthorize("hasAnyRole('ADMIN','DENTIST','PATIENT')")
  public ResponseEntity<Page<AppointmentDTO>> searchAppointments(
      @RequestParam(required = false) @Nullable String patient,
      @RequestParam(required = false) @Nullable String dentist,
      @RequestParam(required = false) @Nullable AppointmentStatus status,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
          @Nullable LocalDate fromDate,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
          @Nullable LocalDate toDate,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "10") int size,
      @Nullable Authentication auth) {
    if (auth == null) {
      // Defensive: @PreAuthorize above makes an unauthenticated request
      // unreachable here (the filter chain answers 401 first), but if the
      // principal is ever missing, route through the ErrorResponse contract.
      throw new StalePrincipalException();
    }

    String scopedPatient = patient;
    String scopedDentist = dentist;
    if (!AuthorizationUtils.hasRole(auth, "ROLE_ADMIN")
        && AuthorizationUtils.hasRole(auth, "ROLE_PATIENT")) {
      PatientResponseDTO currentPatient =
          patientService.findByEmailAsDTO(auth.getName()).orElseThrow(StalePrincipalException::new);
      scopedPatient = currentPatient.getId().toString();
    } else if (!AuthorizationUtils.hasRole(auth, "ROLE_ADMIN")
        && AuthorizationUtils.hasRole(auth, "ROLE_DENTIST")) {
      DentistResponseDTO currentDentist =
          dentistService.findByEmailAsDTO(auth.getName()).orElseThrow(StalePrincipalException::new);
      scopedDentist = currentDentist.getId().toString();
    }

    int safePage = Math.max(page, 0);
    int safeSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
    Pageable pageable = PageRequest.of(safePage, safeSize);
    return ResponseEntity.ok(
        appointmentService.searchAppointments(
            scopedPatient, scopedDentist, status, fromDate, toDate, pageable));
  }

  @Operation(
      summary = "Cancela un turno propio del paciente autenticado, al menos 60 minutos antes")
  @ApiResponse(
      responseCode = "404",
      description = "Turno no encontrado",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "409",
      description = "El turno no está programado o faltan menos de 60 minutos para su inicio",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "200", description = "Turno cancelado")
  @PatchMapping("/{id}/cancel")
  @PreAuthorize("hasRole('PATIENT')")
  public ResponseEntity<AppointmentDTO> cancelOwn(@PathVariable Long id, Authentication auth)
      throws ResourceNotFoundException {
    return ResponseEntity.ok(appointmentService.cancelOwn(auth.getName(), id));
  }

  @Operation(summary = "Cambia el estado de un turno")
  @ApiResponse(
      responseCode = "404",
      description = "Turno no encontrado",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "409",
      description = "Transición de estado inválida",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "200", description = "Turno con su nuevo estado")
  @io.swagger.v3.oas.annotations.parameters.RequestBody(
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schemaProperties =
                  @SchemaProperty(
                      name = "status",
                      schema = @Schema(implementation = AppointmentStatus.class))))
  @PatchMapping("/{id}/status")
  @PreAuthorize("hasAnyRole('ADMIN','DENTIST')")
  public ResponseEntity<AppointmentDTO> updateStatus(
      @PathVariable Long id, @RequestBody Map<String, String> body, Authentication auth)
      throws ResourceNotFoundException {
    // Fix 4: DENTIST can only change status of their own appointments
    if (AuthorizationUtils.hasRole(auth, "ROLE_DENTIST")) {
      AppointmentDTO existing =
          appointmentService
              .findById(id)
              .orElseThrow(
                  () -> new ResourceNotFoundException("Turno no encontrado con ID: " + id));
      DentistResponseDTO dentist =
          dentistService.findByEmailAsDTO(auth.getName()).orElseThrow(StalePrincipalException::new);
      if (!existing.getDentistId().equals(dentist.getId())) {
        throw new AccessDeniedException("No tienes permisos para realizar esta acción");
      }
    }

    String s = body.get("status");
    if (s == null) {
      throw new IllegalArgumentException("El campo 'status' es obligatorio");
    }
    try {
      AppointmentStatus status = AppointmentStatus.valueOf(s);
      AppointmentDTO updated = appointmentService.updateStatus(id, status);
      return ResponseEntity.ok(updated);
    } catch (IllegalArgumentException ex) {
      throw new IllegalArgumentException("Status inválido: " + s);
    }
  }
}
