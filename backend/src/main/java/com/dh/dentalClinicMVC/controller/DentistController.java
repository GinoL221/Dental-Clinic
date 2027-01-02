package com.dh.dentalClinicMVC.controller;

import com.dh.dentalClinicMVC.dto.DentistRequestDTO;
import com.dh.dentalClinicMVC.dto.DentistResponseDTO;
import com.dh.dentalClinicMVC.exception.ErrorResponse;
import com.dh.dentalClinicMVC.exception.PasswordChangeNotAllowedException;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import com.dh.dentalClinicMVC.exception.StalePrincipalException;
import com.dh.dentalClinicMVC.security.AuthorizationUtils;
import com.dh.dentalClinicMVC.service.IDentistService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Objects;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/dentists")
@Tag(name = "Odontólogos", description = "Alta, consulta y actualización de odontólogos")
public class DentistController {

  private static final Logger log = LoggerFactory.getLogger(DentistController.class);

  private final IDentistService dentistService;

  public DentistController(IDentistService dentistService) {
    this.dentistService = dentistService;
  }

  // Endpoint que nos permite agregar un dentista
  @Operation(summary = "Registra un nuevo odontólogo")
  @ApiResponse(
      responseCode = "409",
      description = "Email o matrícula ya registrados",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "201", description = "Registro creado")
  @PostMapping
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<DentistResponseDTO> save(@Valid @RequestBody DentistRequestDTO requestDTO) {
    DentistResponseDTO saved = dentistService.save(requestDTO);
    return ResponseEntity.status(HttpStatus.CREATED).body(saved);
  }

  // Endpoint que nos permite actualizar un dentista (full-replace: PUT /dentists/{id})
  @Operation(summary = "Actualiza un odontólogo (ADMIN o el propio odontólogo)")
  @ApiResponse(
      responseCode = "404",
      description = "Odontólogo no encontrado",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "409",
      description = "Email o matrícula duplicados",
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
  @PreAuthorize("hasAnyRole('ADMIN','DENTIST')")
  public ResponseEntity<DentistResponseDTO> update(
      @PathVariable Long id, @Valid @RequestBody DentistRequestDTO requestDTO, Authentication auth)
      throws ResourceNotFoundException {
    boolean isAdmin = AuthorizationUtils.hasRole(auth, "ROLE_ADMIN");

    if (!isAdmin) {
      DentistResponseDTO own =
          dentistService
              .findByEmailAsDTO(auth.getName())
              .orElseThrow(
                  () -> {
                    log.warn(
                        "Stale principal: no dentist record found for authenticated principal {}",
                        auth.getName());
                    return new StalePrincipalException();
                  });
      if (!own.getId().equals(id)) {
        log.warn("IDOR attempt: dentist {} tried to update record of dentist {}", own.getId(), id);
        throw new AccessDeniedException("No tienes permisos para realizar esta acción");
      }
      requestDTO.setEmail(null); // email not self-changeable here
      requestDTO.setRegistrationNumber(
          null); // avoid confusing unique-constraint collision on self-update
      if (!isBlank(requestDTO.getPassword())) {
        // T5 (auth-security-hardening S1): password rotation goes through
        // /auth/change-password; a self-update carrying a password is rejected
        // with 400 and persists nothing.
        throw new PasswordChangeNotAllowedException();
      }
    }

    DentistResponseDTO updated = dentistService.update(id, requestDTO);
    return ResponseEntity.ok(updated);
  }

  // Endpoint que nos permite eliminar
  @Operation(summary = "Elimina un odontólogo por ID")
  @ApiResponse(
      responseCode = "404",
      description = "Odontólogo no encontrado",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "409",
      description = "El odontólogo tiene turnos asociados o es una cuenta demo protegida",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "204", description = "Eliminado, sin contenido")
  @DeleteMapping("/{id}")
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<Void> delete(@PathVariable Long id) throws ResourceNotFoundException {
    dentistService.delete(id);
    return ResponseEntity.noContent().build();
  }

  // Endpoint que nos permite buscar un dentista por ID
  @Operation(summary = "Obtiene un odontólogo por ID (un odontólogo solo puede verse a sí mismo)")
  @ApiResponse(
      responseCode = "404",
      description = "Odontólogo no encontrado",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "200", description = "Datos del registro")
  @GetMapping("/{id}")
  @PreAuthorize("hasAnyRole('ADMIN','DENTIST')")
  public ResponseEntity<DentistResponseDTO> findById(@PathVariable Long id, Authentication auth)
      throws ResourceNotFoundException {
    boolean isAdmin = AuthorizationUtils.hasRole(auth, "ROLE_ADMIN");
    if (auth != null && !isAdmin) {
      DentistResponseDTO own =
          dentistService.findByEmailAsDTO(auth.getName()).orElseThrow(StalePrincipalException::new);
      if (!own.getId().equals(id)) {
        log.warn("IDOR attempt: dentist {} requested record of dentist {}", own.getId(), id);
        throw new AccessDeniedException("No tienes permisos para realizar esta acción");
      }
    }
    DentistResponseDTO dto = dentistService.findByIdAsDTO(id);
    if (dto == null) {
      throw new ResourceNotFoundException("Odontólogo no encontrado con ID: " + id);
    }
    return ResponseEntity.ok(dto);
  }

  // Endpoint que nos permite devolver todos los dentistas
  @Operation(summary = "Lista todos los odontólogos")
  @GetMapping
  @PreAuthorize("hasAnyRole('ADMIN','DENTIST','PATIENT')")
  public List<DentistResponseDTO> findAll() {
    return dentistService.findAllAsDTO();
  }

  // Endpoint que nos permite buscar un dentista por matrícula
  @Operation(
      summary = "Obtiene un odontólogo por matrícula (un odontólogo solo puede verse a sí mismo)")
  @ApiResponse(
      responseCode = "404",
      description = "Odontólogo no encontrado",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "200", description = "Datos del registro")
  @GetMapping("/registration/{registrationNumber}")
  @PreAuthorize("hasAnyRole('ADMIN','DENTIST')")
  public ResponseEntity<DentistResponseDTO> findByRegistrationNumber(
      @PathVariable Integer registrationNumber, Authentication auth)
      throws ResourceNotFoundException {
    if (auth == null) {
      throw new StalePrincipalException();
    }
    boolean isAdmin = AuthorizationUtils.hasRole(auth, "ROLE_ADMIN");
    if (!isAdmin) {
      DentistResponseDTO own =
          dentistService.findByEmailAsDTO(auth.getName()).orElseThrow(StalePrincipalException::new);
      if (!Objects.equals(own.getRegistrationNumber(), registrationNumber)) {
        log.warn(
            "IDOR attempt: dentist {} requested record of registration {}",
            own.getId(),
            registrationNumber);
        throw new AccessDeniedException("No tienes permisos para realizar esta acción");
      }
    }
    return dentistService
        .findByRegistrationNumberAsDTO(registrationNumber)
        .map(ResponseEntity::ok)
        .orElseThrow(
            () ->
                new ResourceNotFoundException(
                    "Odontólogo no encontrado con matrícula: " + registrationNumber));
  }

  @Operation(summary = "Verifica si un email de odontólogo ya está registrado")
  @GetMapping("/check-email")
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<Boolean> checkEmailExists(@RequestParam String email) {
    boolean exists = dentistService.existsByEmail(email);
    return ResponseEntity.ok(exists);
  }

  @Operation(summary = "Verifica si una matrícula ya está registrada")
  @GetMapping("/check-registration")
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<Boolean> checkRegistrationExists(@RequestParam Integer registrationNumber) {
    boolean exists = dentistService.existsByRegistrationNumber(registrationNumber);
    return ResponseEntity.ok(exists);
  }

  private boolean isBlank(String s) {
    return s == null || s.trim().isEmpty();
  }
}
