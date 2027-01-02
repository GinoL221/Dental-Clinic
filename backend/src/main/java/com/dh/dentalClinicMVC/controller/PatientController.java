package com.dh.dentalClinicMVC.controller;

import com.dh.dentalClinicMVC.dto.PatientRequestDTO;
import com.dh.dentalClinicMVC.dto.PatientResponseDTO;
import com.dh.dentalClinicMVC.dto.PatientTemporaryPasswordDTO;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.exception.ErrorResponse;
import com.dh.dentalClinicMVC.exception.PasswordChangeNotAllowedException;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import com.dh.dentalClinicMVC.exception.StalePrincipalException;
import com.dh.dentalClinicMVC.security.AuthorizationUtils;
import com.dh.dentalClinicMVC.service.IPatientService;
import com.dh.dentalClinicMVC.validation.OnCreate;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/patients")
@Tag(name = "Pacientes", description = "Alta, consulta y actualización de pacientes")
public class PatientController {

  private static final Logger log = LoggerFactory.getLogger(PatientController.class);

  private final IPatientService patientService;

  public PatientController(IPatientService patientService) {
    this.patientService = patientService;
  }

  // Endpoint que nos permite agregar un paciente
  @Operation(summary = "Registra un nuevo paciente")
  @ApiResponse(
      responseCode = "409",
      description = "Email o DNI ya registrados",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "201", description = "Registro creado")
  @PostMapping
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<PatientResponseDTO> save(
      @Validated(OnCreate.class) @RequestBody PatientRequestDTO requestDTO) {
    PatientResponseDTO saved = patientService.save(requestDTO);
    return ResponseEntity.status(HttpStatus.CREATED).body(saved);
  }

  // Endpoint que nos permite actualizar un paciente (full-replace: PUT /patients/{id})
  @Operation(summary = "Actualiza un paciente (ADMIN o el propio paciente)")
  @ApiResponse(
      responseCode = "404",
      description = "Paciente no encontrado",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "409",
      description = "Email o DNI duplicados",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "400",
      description = "Cambio de contraseña en la auto-actualización (usar /auth/change-password)",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "200", description = "Datos actualizados")
  @PutMapping("/{id}")
  @PreAuthorize("hasAnyRole('ADMIN','PATIENT')")
  public ResponseEntity<PatientResponseDTO> update(
      @PathVariable Long id, @Valid @RequestBody PatientRequestDTO requestDTO, Authentication auth)
      throws ResourceNotFoundException {
    boolean isAdmin = AuthorizationUtils.hasRole(auth, "ROLE_ADMIN");
    if (isAdmin) {
      return ResponseEntity.ok(patientService.update(id, requestDTO));
    }
    if (!(auth.getPrincipal() instanceof User principal)) {
      throw new StalePrincipalException();
    }
    PatientResponseDTO own =
        patientService
            .findByEmailAsDTO(auth.getName())
            .orElseThrow(
                () -> {
                  log.warn(
                      "Stale principal: no patient record found for authenticated principal {}",
                      auth.getName());
                  return new StalePrincipalException();
                });
    if (!own.getId().equals(id)) {
      log.warn("IDOR attempt: patient {} tried to update record of patient {}", own.getId(), id);
      throw new AccessDeniedException("No tienes permisos para realizar esta acción");
    }
    requestDTO.setEmail(null); // email not self-changeable here
    requestDTO.setCardIdentity(null); // avoid confusing unique-constraint collision on self-update
    requestDTO.setAdmissionDate(null); // admission date is clinic-managed, not self-changeable
    if (!isBlank(requestDTO.getPassword())) {
      // T5 (auth-security-hardening S1): password rotation goes through
      // /auth/change-password; a self-update carrying a password is rejected
      // with 400 and persists nothing.
      throw new PasswordChangeNotAllowedException();
    }
    if (!own.getId().equals(principal.getId())) {
      throw new StalePrincipalException();
    }
    return ResponseEntity.ok(
        patientService.updateOwn(id, requestDTO, principal.getId(), principal.getTokenVersion()));
  }

  @Operation(
      summary = "Genera una contraseña temporal nueva para un paciente",
      description = "La contraseña anterior y las sesiones abiertas dejan de servir.")
  @ApiResponse(responseCode = "200", description = "Contraseña temporal, visible solo aquí")
  @ApiResponse(
      responseCode = "403",
      description = "Sin permiso o cuenta demo protegida",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "404",
      description = "No es una cuenta de paciente",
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
  public ResponseEntity<PatientTemporaryPasswordDTO> resetPassword(@PathVariable Long id)
      throws ResourceNotFoundException {
    return ResponseEntity.ok()
        .cacheControl(org.springframework.http.CacheControl.noStore())
        .body(patientService.resetPassword(id));
  }

  // Endpoint que nos permite eliminar
  @Operation(summary = "Elimina un paciente por ID")
  @ApiResponse(
      responseCode = "404",
      description = "Paciente no encontrado",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "409",
      description = "El paciente tiene turnos asociados o es una cuenta demo protegida",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "204", description = "Eliminado, sin contenido")
  @DeleteMapping("/{id}")
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<Void> delete(@PathVariable Long id) throws ResourceNotFoundException {
    patientService.delete(id);
    return ResponseEntity.noContent().build();
  }

  // Endpoint que nos permite buscar un paciente por ID
  @Operation(summary = "Obtiene un paciente por ID (un paciente solo puede verse a sí mismo)")
  @ApiResponse(
      responseCode = "404",
      description = "Paciente no encontrado",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "200", description = "Datos del registro")
  @GetMapping("/{id}")
  @PreAuthorize("hasAnyRole('ADMIN','DENTIST','PATIENT')")
  public ResponseEntity<PatientResponseDTO> findById(@PathVariable Long id, Authentication auth)
      throws ResourceNotFoundException {
    boolean privileged = AuthorizationUtils.hasAnyRole(auth, "ROLE_ADMIN", "ROLE_DENTIST");
    if (auth != null && !privileged) {
      PatientResponseDTO own =
          patientService.findByEmailAsDTO(auth.getName()).orElseThrow(StalePrincipalException::new);
      if (!own.getId().equals(id)) {
        log.warn("IDOR attempt: patient {} requested record of patient {}", own.getId(), id);
        throw new AccessDeniedException("No tienes permisos para realizar esta acción");
      }
    }
    PatientResponseDTO dto = patientService.findByIdAsDTO(id);
    if (dto == null) {
      throw new ResourceNotFoundException("Paciente no encontrado con ID: " + id);
    }
    return ResponseEntity.ok(withPhoneForAllowedReader(dto, auth));
  }

  // Endpoint que nos permite devolver todos los pacientes (sin datos sensibles)
  @Operation(summary = "Lista todos los pacientes")
  @GetMapping
  @PreAuthorize("hasAnyRole('ADMIN','DENTIST')")
  public List<PatientResponseDTO> findAll(Authentication auth) {
    return patientService.findAllAsDTO().stream()
        .map(dto -> withPhoneForAllowedReader(dto, auth))
        .toList();
  }

  // Allow-list: only ADMIN and the patient who owns the record read the phone.
  private static PatientResponseDTO withPhoneForAllowedReader(
      PatientResponseDTO dto, Authentication auth) {
    boolean allowed =
        auth != null
            && (AuthorizationUtils.hasRole(auth, "ROLE_ADMIN")
                || (AuthorizationUtils.hasRole(auth, "ROLE_PATIENT")
                    && auth.getName().equalsIgnoreCase(dto.getEmail())));
    if (!allowed) {
      dto.setPhone(null);
    }
    return dto;
  }

  // Endpoint para verificar si un email ya está registrado
  @Operation(summary = "Verifica si un email de paciente ya está registrado")
  @GetMapping("/check-email")
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<Boolean> checkEmailExists(@RequestParam String email) {
    boolean exists = patientService.existsByEmail(email);
    return ResponseEntity.ok(exists);
  }

  // Endpoint para verificar que un cardIdentity ya esté registrado
  @Operation(summary = "Verifica si un número de documento ya está registrado")
  @GetMapping("/check-card-identity")
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<Boolean> checkCardIdentityExists(@RequestParam Integer cardIdentity) {
    boolean exists = patientService.findByCardIdentity(cardIdentity).isPresent();
    return ResponseEntity.ok(exists);
  }

  private boolean isBlank(String s) {
    return s == null || s.trim().isEmpty();
  }
}
