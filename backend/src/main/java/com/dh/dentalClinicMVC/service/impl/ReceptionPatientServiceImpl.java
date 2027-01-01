package com.dh.dentalClinicMVC.service.impl;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.dto.AddressRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientIdentificationRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientIdentificationResponseDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientRegistrationRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientRegistrationResponseDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientSearchRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientSearchResponseDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientSearchResultDTO;
import com.dh.dentalClinicMVC.dto.ReceptionText;
import com.dh.dentalClinicMVC.entity.Address;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.ReceptionIdentification;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.exception.DuplicateResourceException;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.repository.IReceptionIdentificationRepository;
import com.dh.dentalClinicMVC.repository.IUserRepository;
import com.dh.dentalClinicMVC.service.IReceptionPatientService;
import com.dh.dentalClinicMVC.validation.PhoneValidator;
import java.text.Normalizer;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import org.jspecify.annotations.Nullable;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** Logs nothing: everything handled here is personal data. */
@Service
public class ReceptionPatientServiceImpl implements IReceptionPatientService {

  private static final int MAX_RESULTS = 10;
  private static final int MIN_NAME_LENGTH = 2;
  private static final int MAX_NAME_LENGTH = 255;
  private static final Duration IDENTIFICATION_LIFETIME = Duration.ofMinutes(30);
  private static final String SEARCH_MODE_MESSAGE =
      "Buscá por DNI, o por nombre y apellido con al menos 2 caracteres cada uno";
  private static final String MISMATCH_MESSAGE = "No pudimos confirmar la identidad con esos datos";
  // The same text for a taken DNI and a taken email: it must not say which.
  private static final String CONFLICT_MESSAGE =
      "No se puede completar el alta con estos datos. Derivá a administración";

  private final IPatientRepository patientRepository;
  private final IUserRepository userRepository;
  private final UserPasswordPolicy passwordPolicy;
  private final ClinicClock clinicClock;
  private final IReceptionIdentificationRepository identificationRepository;

  public ReceptionPatientServiceImpl(
      IPatientRepository patientRepository,
      IUserRepository userRepository,
      UserPasswordPolicy passwordPolicy,
      ClinicClock clinicClock,
      IReceptionIdentificationRepository identificationRepository) {
    this.patientRepository = patientRepository;
    this.userRepository = userRepository;
    this.passwordPolicy = passwordPolicy;
    this.clinicClock = clinicClock;
    this.identificationRepository = identificationRepository;
  }

  @Override
  @Transactional(readOnly = true)
  public ReceptionPatientSearchResponseDTO search(ReceptionPatientSearchRequestDTO request) {
    List<Patient> found = find(request);
    return new ReceptionPatientSearchResponseDTO(
        found.stream().limit(MAX_RESULTS).map(this::toResult).toList(), found.size() > MAX_RESULTS);
  }

  private List<Patient> find(ReceptionPatientSearchRequestDTO request) {
    Integer dni = request.cardIdentity();
    String firstName = request.firstName();
    String lastName = request.lastName();
    if (dni != null) {
      if (isPresent(firstName) || isPresent(lastName)) {
        throw new IllegalArgumentException(SEARCH_MODE_MESSAGE);
      }
      return patientRepository.findByCardIdentity(dni).stream().toList();
    }
    if (firstName == null
        || lastName == null
        || !isSearchable(firstName)
        || !isSearchable(lastName)) {
      throw new IllegalArgumentException(SEARCH_MODE_MESSAGE);
    }
    // One more than shown tells whether there are others.
    return patientRepository.findByNamePrefixes(
        likePrefix(firstName), likePrefix(lastName), Limit.of(MAX_RESULTS + 1));
  }

  @Override
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ReceptionPatientIdentificationResponseDTO identify(
      ReceptionPatientIdentificationRequestDTO request, Long accountId)
      throws ResourceNotFoundException {
    // Every mismatch, the unknown DNI included, ends in the same exception.
    Patient patient =
        patientRepository
            .findByCardIdentity(request.cardIdentity())
            .filter(found -> found.getEmail().equalsIgnoreCase(request.email()))
            .filter(found -> lastNameMatches(found.getLastName(), request.lastName()))
            .filter(found -> givenNamesMatch(found.getFirstName(), request.firstName()))
            .orElseThrow(() -> new ResourceNotFoundException(MISMATCH_MESSAGE));
    LocalDateTime now = clinicClock.now();
    identificationRepository.deleteExpired(accountId, now);
    identificationRepository.save(
        new ReceptionIdentification(accountId, patient.getId(), now.plus(IDENTIFICATION_LIFETIME)));
    return new ReceptionPatientIdentificationResponseDTO(
        patient.getId(),
        patient.getFirstName(),
        patient.getLastName(),
        ReceptionText.maskDni(patient.getCardIdentity()),
        patient.getPhone());
  }

  @Override
  @Transactional
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public ReceptionPatientRegistrationResponseDTO register(
      ReceptionPatientRegistrationRequestDTO request) {
    // Any account may hold the email; a concurrent insert is caught by the unique constraints.
    if (userRepository.existsByEmailIgnoreCase(request.email())
        || patientRepository.findByCardIdentity(request.cardIdentity()).isPresent()) {
      throw new DuplicateResourceException(CONFLICT_MESSAGE);
    }

    UserPasswordPolicy.PasswordResolution password =
        passwordPolicy.resolveForCreate(
            null, request.firstName(), request.lastName(), request.cardIdentity());
    Patient patient = new Patient();
    patient.setFirstName(request.firstName());
    patient.setLastName(request.lastName());
    patient.setEmail(request.email());
    patient.setCardIdentity(request.cardIdentity());
    patient.setPhone(PhoneValidator.toStored(request.phone()));
    patient.setAddress(toAddress(request.address()));
    patient.setAdmissionDate(clinicClock.now().toLocalDate());
    patient.setRole(Role.PATIENT);
    patient.setPassword(password.encodedPassword());
    patient.setMustChangePassword(password.mustChangePassword());

    Patient saved = store(patient);
    return new ReceptionPatientRegistrationResponseDTO(
        saved.getId(),
        saved.getFirstName(),
        saved.getLastName(),
        saved.getEmail(),
        ReceptionText.maskDni(saved.getCardIdentity()),
        password.rawPassword());
  }

  /** The general handler would name the collided field, so a duplicate is translated here. */
  private Patient store(Patient patient) {
    try {
      return patientRepository.saveAndFlush(patient);
    } catch (DataIntegrityViolationException e) {
      String cause = String.valueOf(e.getMessage()).toLowerCase(Locale.ROOT);
      if (cause.contains("unique") || cause.contains("duplicate")) {
        throw new DuplicateResourceException(CONFLICT_MESSAGE);
      }
      throw e;
    }
  }

  private ReceptionPatientSearchResultDTO toResult(Patient patient) {
    return new ReceptionPatientSearchResultDTO(
        patient.getId(),
        patient.getFirstName(),
        patient.getLastName(),
        ReceptionText.maskDni(patient.getCardIdentity()),
        !isPresent(patient.getPhone()));
  }

  private static @Nullable Address toAddress(@Nullable AddressRequestDTO dto) {
    if (dto == null) {
      return null;
    }
    Address address = new Address();
    address.setStreet(dto.getStreet());
    address.setNumber(dto.getNumber());
    address.setLocation(dto.getLocation());
    address.setProvince(dto.getProvince());
    return address;
  }

  private static boolean isSearchable(String name) {
    return name.length() >= MIN_NAME_LENGTH && name.length() <= MAX_NAME_LENGTH;
  }

  private static String likePrefix(String value) {
    String escaped = value.replace("!", "!!").replace("%", "!%").replace("_", "!_");
    return escaped.toLowerCase(Locale.ROOT) + "%";
  }

  private static boolean lastNameMatches(@Nullable String stored, String given) {
    List<String> said = words(given);
    return stored != null && !said.getFirst().isEmpty() && words(stored).equals(said);
  }

  /** The first name must be given; later (middle) names may be left out, in order. */
  private static boolean givenNamesMatch(@Nullable String stored, String given) {
    if (stored == null) {
      return false;
    }
    List<String> record = words(stored);
    List<String> said = words(given);
    if (said.getFirst().isEmpty() || !record.getFirst().equals(said.getFirst())) {
      return false;
    }
    int next = 1;
    for (String word : record.subList(1, record.size())) {
      if (next < said.size() && said.get(next).equals(word)) {
        next++;
      }
    }
    return next == said.size();
  }

  /** Lower-case words without accents. */
  private static List<String> words(String value) {
    String plain =
        Normalizer.normalize(value, Normalizer.Form.NFD)
            .replaceAll("\\p{M}", "")
            .toLowerCase(Locale.ROOT)
            .strip();
    return Arrays.asList(plain.split("(?U)\\s+", -1));
  }

  private static boolean isPresent(@Nullable String value) {
    return value != null && !value.isEmpty();
  }
}
