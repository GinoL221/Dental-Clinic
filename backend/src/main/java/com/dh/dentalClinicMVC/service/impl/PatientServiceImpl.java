package com.dh.dentalClinicMVC.service.impl;

import com.dh.dentalClinicMVC.configuration.DemoModePolicy;
import com.dh.dentalClinicMVC.dto.PatientRequestDTO;
import com.dh.dentalClinicMVC.dto.PatientRequestMapper;
import com.dh.dentalClinicMVC.dto.PatientResponseDTO;
import com.dh.dentalClinicMVC.dto.PatientTemporaryPasswordDTO;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.exception.DuplicateResourceException;
import com.dh.dentalClinicMVC.exception.ResourceInUseException;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import com.dh.dentalClinicMVC.exception.StalePrincipalException;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.service.IPatientService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
public class PatientServiceImpl implements IPatientService {

  private static final Logger log = LoggerFactory.getLogger(PatientServiceImpl.class);

  private final IPatientRepository patientRepository;
  private final IAppointmentRepository appointmentRepository;
  private final UserPasswordPolicy passwordPolicy;
  private final DemoModePolicy demoModePolicy;
  private final EntityManager entityManager;

  @Autowired
  public PatientServiceImpl(
      IPatientRepository patientRepository,
      IAppointmentRepository appointmentRepository,
      UserPasswordPolicy passwordPolicy,
      DemoModePolicy demoModePolicy,
      EntityManager entityManager) {
    this.patientRepository = patientRepository;
    this.appointmentRepository = appointmentRepository;
    this.passwordPolicy = passwordPolicy;
    this.demoModePolicy = demoModePolicy;
    this.entityManager = entityManager;
  }

  @Override
  @Transactional
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public Patient save(Patient patient) {
    if (isBlank(patient.getFirstName())) {
      throw new IllegalArgumentException("El nombre es requerido");
    }
    if (isBlank(patient.getLastName())) {
      throw new IllegalArgumentException("El apellido es requerido");
    }
    if (patient.getCardIdentity() == null) {
      throw new IllegalArgumentException("DNI (cardIdentity) es requerido");
    }
    if (patient.getAdmissionDate() == null) {
      throw new IllegalArgumentException("La fecha de ingreso es requerida");
    }
    if (patient.getEmail() != null && existsByEmail(patient.getEmail())) {
      throw new DuplicateResourceException("El email ya está registrado");
    }
    if (existsByCardIdentity(patient.getCardIdentity())) {
      throw new DuplicateResourceException("El DNI ya está registrado");
    }

    UserPasswordPolicy.PasswordResolution pwRes =
        passwordPolicy.resolveForCreate(
            patient.getPassword(),
            patient.getFirstName(),
            patient.getLastName(),
            patient.getCardIdentity());
    patient.setPassword(pwRes.encodedPassword());
    patient.setMustChangePassword(pwRes.mustChangePassword());
    patient.setTemporaryPassword(pwRes.rawPassword());

    // Asignar rol por defecto si no viene
    if (patient.getRole() == null) {
      patient.setRole(Role.PATIENT);
    }

    Patient saved = patientRepository.save(patient);
    saved.setTemporaryPassword(pwRes.rawPassword());
    return saved;
  }

  @Override
  @Transactional
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public PatientResponseDTO save(PatientRequestDTO requestDTO) {
    if (requestDTO.getEmail() != null && existsByEmail(requestDTO.getEmail())) {
      throw new DuplicateResourceException("El email ya está registrado");
    }
    if (requestDTO.getCardIdentity() != null
        && existsByCardIdentity(requestDTO.getCardIdentity())) {
      throw new DuplicateResourceException("El DNI ya está registrado");
    }
    Patient patient = PatientRequestMapper.toEntity(requestDTO);
    Patient saved = save(patient);
    PatientResponseDTO dto = findByIdAsDTO(saved.getId());
    if (dto != null) {
      dto.setTemporaryPassword(saved.getTemporaryPassword());
      dto.setMustChangePassword(saved.isMustChangePassword());
    }
    return dto;
  }

  @Override
  @Transactional
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public PatientResponseDTO update(Long id, PatientRequestDTO requestDTO)
      throws ResourceNotFoundException {
    Patient patient =
        patientRepository
            .findById(id)
            .orElseThrow(
                () -> new ResourceNotFoundException("Paciente no encontrado con id: " + id));
    patient = lockUnchanged(patient);

    if (requestDTO.getEmail() != null
        && !requestDTO.getEmail().equalsIgnoreCase(patient.getEmail())
        && existsByEmail(requestDTO.getEmail())) {
      throw new DuplicateResourceException("El email ya está registrado");
    }
    if (requestDTO.getCardIdentity() != null
        && !requestDTO.getCardIdentity().equals(patient.getCardIdentity())
        && existsByCardIdentity(requestDTO.getCardIdentity())) {
      throw new DuplicateResourceException("El DNI ya está registrado");
    }

    Patient updatedEntity = PatientRequestMapper.toEntity(requestDTO);
    updatedEntity.setId(id);
    applyUpdate(patient, updatedEntity);

    return findByIdAsDTO(id);
  }

  @Override
  @Transactional
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public PatientResponseDTO updateOwn(
      Long id, PatientRequestDTO requestDTO, Long principalId, int principalTokenVersion)
      throws ResourceNotFoundException {
    int currentVersion = lockPatient(id);
    if (!id.equals(principalId) || currentVersion != principalTokenVersion) {
      throw new StalePrincipalException();
    }
    return update(id, requestDTO);
  }

  private int lockPatient(Long id) throws ResourceNotFoundException {
    return patientRepository
        .lockTokenVersion(id)
        .orElseThrow(() -> new ResourceNotFoundException("Paciente no encontrado con id: " + id));
  }

  @Override
  @Transactional
  public PatientTemporaryPasswordDTO resetPassword(Long id) throws ResourceNotFoundException {
    Patient patient =
        patientRepository
            .findById(id)
            .filter(found -> found.getRole() == Role.PATIENT)
            .orElseThrow(
                () -> new ResourceNotFoundException("No se encontró la cuenta de paciente"));
    if (demoModePolicy.isProtectedDemoAccount(patient.getEmail())) {
      throw new AccessDeniedException("No se pueden modificar las credenciales de una cuenta demo");
    }
    int version = patient.getTokenVersion();
    // Hashing is slow, so it happens before taking the row lock.
    UserPasswordPolicy.PasswordResolution password =
        passwordPolicy.resolveForCreate(null, patient.getFirstName(), patient.getLastName(), null);
    int currentVersion = lockPatient(id);
    patient = reloadLocked(patient);
    // The email may have changed before the lock, so the demo protection is checked again.
    if (demoModePolicy.isProtectedDemoAccount(patient.getEmail())) {
      throw new AccessDeniedException("No se pueden modificar las credenciales de una cuenta demo");
    }
    PatientTemporaryPasswordDTO response =
        new PatientTemporaryPasswordDTO(
            patient.getId(),
            patient.getFirstName(),
            patient.getLastName(),
            patient.getEmail(),
            password.rawPassword());
    if (currentVersion != version
        || patientRepository.replaceWithTemporaryPassword(id, version, password.encodedPassword())
            != 1) {
      log.warn("Temporary password rejected for patient id {}: the account changed", id);
      throw new ResourceInUseException(
          "La cuenta cambió mientras generábamos la contraseña. Volvé a intentarlo.");
    }
    // A lost response leaves the outcome unknown to the administrator, so only a commit is logged.
    TransactionSynchronizationManager.registerSynchronization(
        new TransactionSynchronization() {
          @Override
          public void afterCommit() {
            log.info("Temporary password generated for patient id {}", id);
          }
        });
    return response;
  }

  @Override
  @Transactional
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public void update(Patient patient) {
    if (patient.getId() == null) {
      throw new IllegalArgumentException("Patient ID cannot be null");
    }

    Patient existing =
        patientRepository
            .findById(patient.getId())
            .orElseThrow(
                () ->
                    new IllegalArgumentException(
                        "Paciente no encontrado con id: " + patient.getId()));
    try {
      existing = lockUnchanged(existing);
    } catch (ResourceNotFoundException ex) {
      throw new IllegalArgumentException("Paciente no encontrado con id: " + patient.getId());
    }
    applyUpdate(existing, patient);
  }

  /**
   * Locks the account and returns it reloaded, unless its credentials changed since it was read.
   */
  private Patient lockUnchanged(Patient patient) throws ResourceNotFoundException {
    int observedVersion = patient.getTokenVersion();
    if (lockPatient(patient.getId()) != observedVersion) {
      throw new ResourceInUseException(
          "La cuenta cambió durante la operación. Volvé a intentarlo.");
    }
    return reloadLocked(patient);
  }

  /**
   * Reloads under a current locking read; refresh cascades to the eager address and can fail inside
   * Hibernate when that address is already in the persistence context.
   */
  private Patient reloadLocked(Patient patient) {
    Long id = patient.getId();
    entityManager.detach(patient);
    return Objects.requireNonNull(
        entityManager.find(Patient.class, id, LockModeType.PESSIMISTIC_WRITE));
  }

  private void applyUpdate(Patient existing, Patient patient) {
    boolean emailChanged =
        patient.getEmail() != null && !patient.getEmail().trim().equals(existing.getEmail());
    boolean passwordProvided = !isBlank(patient.getPassword());

    if (demoModePolicy.isProtectedDemoAccount(existing.getEmail())
        && (emailChanged || passwordProvided)) {
      throw new ResourceInUseException(
          "No se pueden modificar las credenciales de una cuenta demo");
    }

    if (passwordProvided && patient.getPassword().trim().length() < 6) {
      throw new IllegalArgumentException("La contraseña debe tener al menos 6 caracteres");
    }

    // Actualizar solo campos no nulos
    if (patient.getFirstName() != null) existing.setFirstName(patient.getFirstName());
    if (patient.getLastName() != null) existing.setLastName(patient.getLastName());
    if (patient.getEmail() != null) existing.setEmail(patient.getEmail());
    if (patient.getCardIdentity() != null) existing.setCardIdentity(patient.getCardIdentity());
    if (patient.getAdmissionDate() != null) existing.setAdmissionDate(patient.getAdmissionDate());
    if (patient.getAddress() != null) existing.setAddress(patient.getAddress());
    // A missing or blank phone keeps the stored one.
    if (!isBlank(patient.getPhone())) existing.setPhone(patient.getPhone());

    // Password: conservar si no viene; si viene, solo rotar el hash y bump-ear tokenVersion
    // cuando el hash resuelto difiere del almacenado (T5, S7): re-enviar la misma contraseña
    // es un no-op y no debe revocar JWTs vivos.
    if (!isBlank(patient.getPassword())) {
      String resolved =
          passwordPolicy.resolveForUpdate(patient.getPassword(), existing.getPassword());
      if (!resolved.equals(existing.getPassword())) {
        existing.setPassword(resolved);
        existing.setTokenVersion(existing.getTokenVersion() + 1);
      }
    }

    // Role: si viene en request usarla, si no conservar la existente o asignar PATIENT por defecto.
    // Defensa en profundidad: los roles de personal (ADMIN, RECEPTIONIST) nunca se aceptan por
    // esta vía, incluso si un futuro caller se saltea el strip que hace el controller.
    if (patient.getRole() != null && !patient.getRole().isStaff()) {
      existing.setRole(patient.getRole());
    } else if (existing.getRole() == null) {
      existing.setRole(Role.PATIENT);
    }

    patientRepository.save(existing);
  }

  @Override
  @Transactional
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public void delete(Long id) throws ResourceNotFoundException {
    Optional<Patient> patientToLookFor = findById(id);

    if (patientToLookFor.isPresent()) {
      if (demoModePolicy.isProtectedDemoAccount(patientToLookFor.get().getEmail())) {
        throw new ResourceInUseException("No se puede eliminar una cuenta demo");
      }
      // S3 (frontend-debt-and-cascade): un paciente con turnos asociados no se elimina
      // (misma política de bloqueo que el odontólogo). Los turnos nunca se borran en cascada.
      if (appointmentRepository.existsByPatientId(id)) {
        throw new ResourceInUseException(
            "El paciente tiene turnos asociados y no puede eliminarse");
      }
      patientRepository.deleteById(id);
    } else {
      throw new ResourceNotFoundException("No se pudo eliminar el paciente con el id: " + id);
    }
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<Patient> findById(Long id) {
    return patientRepository.findById(id);
  }

  @Override
  @Transactional(readOnly = true)
  public List<Patient> findAll() {
    return patientRepository.findAll();
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<Patient> findByCardIdentity(Integer cardIdentity) {
    return patientRepository.findByCardIdentity(cardIdentity);
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<Patient> findByEmail(String email) {
    return patientRepository.findByEmail(email);
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<PatientResponseDTO> findByEmailAsDTO(String email) {
    return patientRepository.findByEmail(email).map(this::convertToDTO);
  }

  @Override
  @Transactional(readOnly = true)
  public boolean existsByEmail(String email) {
    return patientRepository.findByEmail(email).isPresent();
  }

  @Override
  @Transactional(readOnly = true)
  public boolean existsByCardIdentity(Integer cardIdentity) {
    return patientRepository.findByCardIdentity(cardIdentity).isPresent();
  }

  private boolean isBlank(String s) {
    return s == null || s.trim().isEmpty();
  }

  @Override
  @Transactional(readOnly = true)
  public List<PatientResponseDTO> findAllAsDTO() {
    return patientRepository.findAll().stream()
        .map(this::convertToDTO)
        .collect(Collectors.toList());
  }

  @Override
  @Transactional(readOnly = true)
  public PatientResponseDTO findByIdAsDTO(Long id) {
    Optional<Patient> patient = patientRepository.findById(id);
    return patient.map(this::convertToDTO).orElse(null);
  }

  private PatientResponseDTO convertToDTO(Patient patient) {
    PatientResponseDTO dto =
        new PatientResponseDTO(
            patient.getId(),
            patient.getFirstName(),
            patient.getLastName(),
            patient.getEmail(),
            patient.getCardIdentity(),
            patient.getAdmissionDate(),
            patient.getAddress());
    dto.setPhone(patient.getPhone());
    return dto;
  }
}
