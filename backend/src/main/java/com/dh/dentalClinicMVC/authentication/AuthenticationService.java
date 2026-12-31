package com.dh.dentalClinicMVC.authentication;

import com.dh.dentalClinicMVC.configuration.DemoModePolicy;
import com.dh.dentalClinicMVC.configuration.JwtService;
import com.dh.dentalClinicMVC.entity.*;
import com.dh.dentalClinicMVC.exception.DuplicateResourceException;
import com.dh.dentalClinicMVC.exception.InvalidPrincipalRoleException;
import com.dh.dentalClinicMVC.exception.ResourceInUseException;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import com.dh.dentalClinicMVC.exception.StalePrincipalException;
import com.dh.dentalClinicMVC.repository.IAddressRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.repository.IUserRepository;
import com.dh.dentalClinicMVC.service.impl.UserPasswordPolicy;
import com.dh.dentalClinicMVC.validation.PhoneValidator;
import java.security.SecureRandom;
import java.time.LocalDate;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthenticationService {

  private final IUserRepository userRepository;
  private final IPatientRepository patientRepository;
  private final IAddressRepository addressRepository;
  private final PasswordEncoder passwordEncoder;
  private final JwtService jwtService;
  private final AuthenticationManager authenticationManager;
  private final DemoModePolicy demoModePolicy;
  private final UserPasswordPolicy userPasswordPolicy;
  private final SecureRandom random = new SecureRandom();

  public AuthenticationService(
      IUserRepository userRepository,
      IPatientRepository patientRepository,
      IAddressRepository addressRepository,
      PasswordEncoder passwordEncoder,
      JwtService jwtService,
      AuthenticationManager authenticationManager) {
    this(
        userRepository,
        patientRepository,
        addressRepository,
        passwordEncoder,
        jwtService,
        authenticationManager,
        DemoModePolicy.disabled(),
        new UserPasswordPolicy(passwordEncoder));
  }

  @Autowired
  public AuthenticationService(
      IUserRepository userRepository,
      IPatientRepository patientRepository,
      IAddressRepository addressRepository,
      PasswordEncoder passwordEncoder,
      JwtService jwtService,
      AuthenticationManager authenticationManager,
      DemoModePolicy demoModePolicy,
      UserPasswordPolicy userPasswordPolicy) {
    this.userRepository = userRepository;
    this.patientRepository = patientRepository;
    this.addressRepository = addressRepository;
    this.passwordEncoder = passwordEncoder;
    this.jwtService = jwtService;
    this.authenticationManager = authenticationManager;
    this.demoModePolicy = demoModePolicy;
    this.userPasswordPolicy = userPasswordPolicy;
  }

  // Clearly fictitious: the visitor never provides data.
  private static final String DEMO_REGISTRATION_PHONE = "+54 11 0000-0000";

  private static final Logger log = LoggerFactory.getLogger(AuthenticationService.class);

  // Registra un nuevo usuario en el sistema
  @Transactional
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public AuthenticationResponse register(RegisterRequest request) {
    if (demoModePolicy.isEnabled()) {
      throw new IllegalArgumentException(
          "En modo demo no se aceptan datos personales: usá el registro de demostración");
    }

    // Validar rol y contraseña ANTES de consultar duplicados para no exponer un oráculo
    // de existencia de emails sin efectos secundarios (ej. role=ADMIN -> 400 siempre).
    Role requested = request.getRole() == null ? Role.PATIENT : request.getRole();
    if (requested != Role.PATIENT) {
      log.warn(
          "Public registration rejected requested role={} for email {}",
          requested,
          request.getEmail());
      throw new IllegalArgumentException(
          "El registro público solo permite crear cuentas de pacientes");
    }

    if (isBlank(request.getPassword())) {
      throw new IllegalArgumentException("La contraseña es requerida");
    }

    // Verificar si el email ya existe. Mismo contrato que el resto de los recursos:
    // duplicado -> 409 con ErrorResponse (antes 400, inconsistente con pacientes/odontólogos).
    if (userRepository.findByEmail(request.getEmail()).isPresent()) {
      throw new DuplicateResourceException("El email ya está registrado");
    }

    User savedUser = createPatient(request);

    // Generar token JWT
    var jwtToken = jwtService.generateToken(savedUser);
    return AuthenticationResponse.builder()
        .token(jwtToken)
        .role(savedUser.getRole().name())
        .id(savedUser.getId())
        .firstName(savedUser.getFirstName())
        .lastName(savedUser.getLastName())
        .email(savedUser.getEmail())
        .mustChangePassword(false)
        .build();
  }

  // Alta de un paciente ficticio: ningún dato proviene del visitante.
  @Transactional
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public DemoRegistrationResponse registerDemo(boolean hasVisitorInput)
      throws ResourceNotFoundException {
    if (!demoModePolicy.isEnabled()) {
      throw new ResourceNotFoundException("Recurso no encontrado");
    }
    if (hasVisitorInput) {
      throw new IllegalArgumentException("El registro de demostración no acepta datos");
    }

    String password = userPasswordPolicy.generateSecureTemporaryPassword();
    User savedUser =
        createPatient(
            RegisterRequest.builder()
                .firstName("Paciente")
                .lastName("Demo")
                .email("demo-" + UUID.randomUUID() + "@demo.invalid")
                .password(password)
                .cardIdentity(unusedFictitiousCardIdentity())
                .phone(DEMO_REGISTRATION_PHONE)
                .address(
                    RegisterAddressRequest.builder()
                        .street("Calle Ficticia")
                        .number(1 + random.nextInt(9_999))
                        .location("Ciudad Demo")
                        .province("Provincia Demo")
                        .build())
                .build());

    return new DemoRegistrationResponse(
        jwtService.generateToken(savedUser),
        savedUser.getRole().name(),
        savedUser.getEmail(),
        password);
  }

  // The unique constraint stays the final guard against two concurrent equal draws.
  private int unusedFictitiousCardIdentity() {
    int candidate;
    do {
      candidate = 900_000_000 + random.nextInt(100_000_000);
    } while (patientRepository.findByCardIdentity(candidate).isPresent());
    return candidate;
  }

  private User createPatient(RegisterRequest request) {
    // Validar que se proporcione DNI para pacientes y nombre/apellido
    if (isBlank(request.getFirstName())) {
      throw new IllegalArgumentException("El nombre es requerido");
    }
    if (isBlank(request.getLastName())) {
      throw new IllegalArgumentException("El apellido es requerido");
    }
    if (request.getCardIdentity() == null) {
      throw new IllegalArgumentException("DNI es requerido para pacientes");
    }

    Patient patient = new Patient();

    // Setear campos heredados de User
    patient.setFirstName(request.getFirstName());
    patient.setLastName(request.getLastName());
    patient.setEmail(request.getEmail());
    // Always encode the raw password here: storing a client-supplied bcrypt-shaped value
    // verbatim would let the caller plant a hash whose preimage they know.
    patient.setPassword(passwordEncoder.encode(request.getPassword()));
    patient.setRole(Role.PATIENT);

    // Setear campos específicos de Patient
    patient.setCardIdentity(request.getCardIdentity());
    patient.setPhone(PhoneValidator.toStored(request.getPhone()));
    patient.setAdmissionDate(
        request.getAdmissionDate() != null ? request.getAdmissionDate() : LocalDate.now());

    // Manejar dirección si existe
    if (request.getAddress() != null) {
      Address address =
          Address.builder()
              .street(request.getAddress().getStreet())
              .number(request.getAddress().getNumber())
              .location(request.getAddress().getLocation())
              .province(request.getAddress().getProvince())
              .build();

      Address savedAddress = addressRepository.save(address);
      patient.setAddress(savedAddress);
    }

    return patientRepository.save(patient);
  }

  public boolean emailExists(String email) {
    return userRepository.findByEmail(email).isPresent();
  }

  public SessionProfileResponse getSessionProfile(String email) {
    User user = userRepository.findByEmail(email).orElseThrow(StalePrincipalException::new);
    return new SessionProfileResponse(
        user.getId(),
        user.getFirstName(),
        user.getLastName(),
        user.getEmail(),
        user.getRole().name(),
        user.isMustChangePassword());
  }

  // Login de usuario existente
  public AuthenticationResponse login(AuthenticationRequest request) {
    // Guarda de integridad de datos. DEBE correr ANTES de authenticate(): un
    // authenticate() exitoso construye la Authentication a partir de
    // UserDetails.getAuthorities(), que desreferencia role.name() y haría NPE (500
    // crudo) antes de cualquier guarda posterior. Ver design.md, Claim B.
    // Una fila ausente NO se rechaza acá: cae al flujo normal de credenciales.
    userRepository
        .findByEmail(request.getEmail())
        .ifPresent(
            candidate -> {
              if (candidate.getRole() == null) {
                log.error("Login rejected: users row for {} has a null role", request.getEmail());
                throw new InvalidPrincipalRoleException();
              }
            });

    // Auténtica al usuario utilizando el email y la contraseña proporcionados
    authenticationManager.authenticate(
        new UsernamePasswordAuthenticationToken(request.getEmail(), request.getPassword()));

    // Busca al usuario en la base de datos por su email. En circunstancias normales esto
    // siempre encuentra la fila: authenticationManager.authenticate() ya validó que el
    // usuario existe y la contraseña es correcta unas líneas antes. Si no aparece acá, es
    // una condición de carrera genuina (la fila se borró entre el authenticate() y este
    // re-fetch), no un error del cliente — se deja como 500 (vía el handler genérico) pero
    // con un mensaje de log accionable en vez de la NoSuchElementException muda de antes.
    var user =
        userRepository
            .findByEmail(request.getEmail())
            .orElseThrow(
                () -> {
                  log.error(
                      "Race condition on login: user row for {} vanished between"
                          + " authenticationManager.authenticate() and the immediate"
                          + " findByEmail() re-fetch",
                      request.getEmail());
                  return new IllegalStateException(
                      "User row disappeared between authentication and lookup for email: "
                          + request.getEmail());
                });

    // Genera un token JWT para el usuario autenticado
    var jwt = jwtService.generateToken(user);

    // Devuelve la respuesta con el token generado y los datos del usuario
    return AuthenticationResponse.builder()
        .token(jwt)
        .role(user.getRole().name())
        .id(user.getId())
        .firstName(user.getFirstName())
        .lastName(user.getLastName())
        .email(user.getEmail())
        .mustChangePassword(user.isMustChangePassword())
        .build();
  }

  @Transactional
  public void changePassword(User principal, ChangePasswordRequest request) {
    String email = principal.getEmail();
    if (demoModePolicy.isProtectedDemoAccount(email)) {
      throw new ResourceInUseException("No se puede cambiar la contraseña de una cuenta demo");
    }
    User user = userRepository.findByEmail(email).orElseThrow(StalePrincipalException::new);
    if (!passwordEncoder.matches(request.getCurrentPassword(), user.getPassword())) {
      throw new IllegalArgumentException("La contraseña actual es incorrecta");
    }
    if (passwordEncoder.matches(request.getNewPassword(), user.getPassword())) {
      throw new IllegalArgumentException("La nueva contraseña debe ser diferente a la actual");
    }
    if (!principal.getId().equals(user.getId())
        || user.getTokenVersion() != principal.getTokenVersion()
        || userRepository.changePasswordIfCurrent(
                principal.getId(),
                principal.getTokenVersion(),
                passwordEncoder.encode(request.getNewPassword()))
            != 1) {
      throw new ResourceInUseException(
          "La sesión cambió durante la operación; iniciá sesión nuevamente");
    }
    log.info("Password changed successfully for user {}", email);
  }

  @Transactional
  public void logout(User principal) {
    String email = principal.getEmail();
    User user = userRepository.findByEmail(email).orElseThrow(StalePrincipalException::new);
    if (demoModePolicy.isProtectedDemoAccount(email)) {
      log.info("Skipping server-side token revocation on logout for shared demo account {}", email);
      return;
    }
    if (!principal.getId().equals(user.getId())
        || user.getTokenVersion() != principal.getTokenVersion()
        || userRepository.revokeSession(principal.getId(), principal.getTokenVersion()) != 1) {
      throw new ResourceInUseException(
          "La sesión cambió durante la operación; iniciá sesión nuevamente");
    }
    log.info("Session tokens revoked on logout for user {}", email);
  }

  private boolean isBlank(String s) {
    return s == null || s.isBlank();
  }
}
