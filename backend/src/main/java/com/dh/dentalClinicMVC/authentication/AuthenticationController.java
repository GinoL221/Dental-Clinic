package com.dh.dentalClinicMVC.authentication;

import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.exception.ErrorResponse;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.io.IOException;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/auth")
@Tag(name = "Autenticación", description = "Registro, inicio de sesión y sesión del usuario")
@RequiredArgsConstructor
public class AuthenticationController {
  private final AuthenticationService authenticationService;
  private final DemoConfigService demoConfigService;

  // Maneja la solicitud de registro de un nuevo usuario
  @Operation(summary = "Registra una nueva cuenta de paciente")
  @ApiResponse(
      responseCode = "409",
      description = "El email ya está registrado",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "429",
      description = "Demasiadas solicitudes desde la misma IP",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "200", description = "Cuenta creada y sesión iniciada")
  @SecurityRequirements
  @PostMapping("/register")
  public ResponseEntity<AuthenticationResponse> register(
      @Valid @RequestBody RegisterRequest request) {
    return ResponseEntity.ok(authenticationService.register(request));
  }

  @Operation(summary = "Describe el modo demo vigente")
  @SecurityRequirements
  @GetMapping("/demo-config")
  public ResponseEntity<DemoConfigResponse> demoConfig() {
    return ResponseEntity.ok(demoConfigService.current());
  }

  @Operation(summary = "Crea un paciente ficticio en modo demo; no admite datos de entrada")
  @ApiResponse(responseCode = "200", description = "Sesión y credenciales del paciente ficticio")
  @ApiResponse(
      responseCode = "400",
      description = "La solicitud incluye datos",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "404",
      description = "El modo demo está desactivado",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "429",
      description = "Demasiadas solicitudes desde la misma IP",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @SecurityRequirements
  @PostMapping("/register/demo")
  public ResponseEntity<DemoRegistrationResponse> registerDemo(HttpServletRequest request)
      throws IOException, ResourceNotFoundException {
    boolean hasInput =
        !request.getParameterMap().isEmpty()
            || request.getContentLengthLong() > 0
            || request.getInputStream().read() != -1;
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(authenticationService.registerDemo(hasInput));
  }

  // Maneja la solicitud de inicio de sesión de un usuario existente
  @Operation(summary = "Inicia sesión y devuelve el token JWT")
  @ApiResponse(
      responseCode = "429",
      description = "Demasiadas solicitudes desde la misma IP",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "200", description = "Sesión iniciada")
  @SecurityRequirements
  @PostMapping("/login")
  public ResponseEntity<AuthenticationResponse> login(
      @Valid @RequestBody AuthenticationRequest request) {
    return ResponseEntity.ok(authenticationService.login(request));
  }

  // Verifica si el email ya está registrado
  @Operation(summary = "Verifica si un email ya está registrado")
  @ApiResponse(
      responseCode = "429",
      description = "Demasiadas solicitudes desde la misma IP",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "200", description = "true si el email ya está registrado")
  @GetMapping("/check-email")
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<Boolean> checkEmailExists(@RequestParam String email) {
    return ResponseEntity.ok(authenticationService.emailExists(email));
  }

  @Operation(summary = "Devuelve el perfil de la sesión autenticada")
  @GetMapping("/me")
  @PreAuthorize("isAuthenticated()")
  public ResponseEntity<SessionProfileResponse> me(Authentication authentication) {
    return ResponseEntity.ok(authenticationService.getSessionProfile(authentication.getName()));
  }

  @Operation(summary = "Cambia la contraseña del usuario autenticado")
  @ApiResponse(
      responseCode = "409",
      description = "No se puede modificar la contraseña de una cuenta demo protegida",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(
      responseCode = "429",
      description = "Demasiadas solicitudes desde la misma IP",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @ApiResponse(responseCode = "204", description = "Contraseña cambiada")
  @PostMapping("/change-password")
  @PreAuthorize("isAuthenticated()")
  public ResponseEntity<Void> changePassword(
      @Valid @RequestBody ChangePasswordRequest request, Authentication authentication) {
    authenticationService.changePassword(resolveAuthenticatedUser(authentication), request);
    return ResponseEntity.noContent().build();
  }

  @Operation(summary = "Cierra sesión e invalida los tokens JWT emitidos previamente")
  @ApiResponse(responseCode = "204", description = "Sesión cerrada")
  @ApiResponse(
      responseCode = "409",
      description = "La sesión cambió antes de completar la operación",
      content =
          @Content(
              mediaType = MediaType.APPLICATION_JSON_VALUE,
              schema = @Schema(implementation = ErrorResponse.class)))
  @PostMapping("/logout")
  @PreAuthorize("isAuthenticated()")
  public ResponseEntity<Void> logout(Authentication authentication) {
    authenticationService.logout(resolveAuthenticatedUser(authentication));
    return ResponseEntity.noContent().build();
  }

  private User resolveAuthenticatedUser(Authentication authentication) {
    if (authentication == null
        || !authentication.isAuthenticated()
        || !(authentication.getPrincipal() instanceof User user)
        || user.getId() == null) {
      throw new com.dh.dentalClinicMVC.exception.StalePrincipalException();
    }
    return user;
  }
}
