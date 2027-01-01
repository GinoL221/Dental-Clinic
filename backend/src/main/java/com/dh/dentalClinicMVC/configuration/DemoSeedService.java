package com.dh.dentalClinicMVC.configuration;

import com.dh.dentalClinicMVC.entity.Address;
import com.dh.dentalClinicMVC.entity.Appointment;
import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.Specialty;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.repository.IAddressRepository;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.repository.ISpecialtyRepository;
import com.dh.dentalClinicMVC.repository.IUserRepository;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Shared idempotent demo dataset seeder used by {@link DataInitializer} (dev) and {@link
 * DemoModeInitializer} (opt-in prod demo mode).
 */
@Service
public class DemoSeedService {

  private static final Logger log = LoggerFactory.getLogger(DemoSeedService.class);

  private final IUserRepository userRepository;
  private final IDentistRepository dentistRepository;
  private final IPatientRepository patientRepository;
  private final IAddressRepository addressRepository;
  private final IAppointmentRepository appointmentRepository;
  private final ISpecialtyRepository specialtyRepository;
  private final PasswordEncoder passwordEncoder;
  private final DemoTreatmentCatalogue treatmentCatalogue;

  public DemoSeedService(
      IUserRepository userRepository,
      IDentistRepository dentistRepository,
      IPatientRepository patientRepository,
      IAddressRepository addressRepository,
      IAppointmentRepository appointmentRepository,
      ISpecialtyRepository specialtyRepository,
      PasswordEncoder passwordEncoder,
      DemoTreatmentCatalogue treatmentCatalogue) {
    this.userRepository = userRepository;
    this.dentistRepository = dentistRepository;
    this.patientRepository = patientRepository;
    this.addressRepository = addressRepository;
    this.appointmentRepository = appointmentRepository;
    this.specialtyRepository = specialtyRepository;
    this.passwordEncoder = passwordEncoder;
    this.treatmentCatalogue = treatmentCatalogue;
  }

  /** The catalogue is checked apart: an earlier demo database has its people but no treatments. */
  @Transactional
  public void seedIfEmpty() {
    Optional<People> seeded = seedPeopleIfEmpty();
    treatmentCatalogue.seedIfEmpty();
    // Appointments name a treatment, so they come after the catalogue.
    seeded.ifPresent(
        people -> {
          saveAppointments(people.patients(), people.dentists());
          log.info(
              "DemoSeedService: seed completado — {} usuarios, {} citas.",
              userRepository.count(),
              appointmentRepository.count());
        });
  }

  private record People(Map<String, Patient> patients, Map<String, Dentist> dentists) {}

  private Optional<People> seedPeopleIfEmpty() {
    if (userRepository.findByEmail("admin@dentalclinic.com").isPresent()) {
      log.info("DemoSeedService: datos demo ya presentes, omitiendo seed.");
      return Optional.empty();
    }
    log.info("DemoSeedService: insertando datos demo...");

    Specialty ortodoncia =
        saveSpecialty("Ortodoncia", "Corrección de la alineación dental y mandibular");
    Specialty endodoncia = saveSpecialty("Endodoncia", "Tratamiento del conducto radicular");
    Specialty cirugia = saveSpecialty("Cirugía Oral", "Extracciones complejas y cirugías bucales");
    Specialty estetica =
        saveSpecialty("Odontología Estética", "Blanqueamiento, carillas y coronas estéticas");
    Specialty periodoncia =
        saveSpecialty("Periodoncia", "Tratamiento de encías y tejidos de soporte");
    Specialty pediatrica =
        saveSpecialty("Odontología Pediátrica", "Atención dental especializada en niños");

    User admin = new User();
    admin.setFirstName("Admin");
    admin.setLastName("Sistema");
    admin.setEmail("admin@dentalclinic.com");
    admin.setPassword(passwordEncoder.encode("admin123"));
    admin.setRole(Role.ADMIN);
    userRepository.save(admin);

    Dentist maria =
        saveDentist(
            "María",
            "González",
            "maria.gonzalez@dentalclinic.com",
            "maria123",
            12345,
            List.of(ortodoncia, estetica));
    Dentist carlos =
        saveDentist(
            "Carlos",
            "Rodríguez",
            "carlos.rodriguez@dentalclinic.com",
            "carlos123",
            23456,
            List.of(endodoncia, cirugia));
    Dentist ana =
        saveDentist(
            "Ana",
            "Martínez",
            "ana.martinez@dentalclinic.com",
            "ana123",
            34567,
            List.of(cirugia, periodoncia));
    Dentist luis =
        saveDentist(
            "Luis",
            "Fernández",
            "luis.fernandez@dentalclinic.com",
            "luis123",
            45678,
            List.of(estetica, pediatrica));

    Patient juan =
        savePatient(
            "Juan",
            "Pérez",
            "juan.perez@email.com",
            "juan123",
            12345678,
            "+54 11 0000-0001",
            "Av. Corrientes",
            1234,
            "CABA",
            "CABA",
            LocalDate.now().minusMonths(6));
    Patient mlopez =
        savePatient(
            "María",
            "López",
            "maria.lopez@email.com",
            "maria456",
            23456789,
            "+54 11 0000-0002",
            "San Martín",
            567,
            "San Isidro",
            "Buenos Aires",
            LocalDate.now().minusMonths(5));
    Patient cgarcia =
        savePatient(
            "Carlos",
            "García",
            "carlos.garcia@email.com",
            "carlos456",
            34567890,
            "+54 11 0000-0003",
            "Rivadavia",
            890,
            "Córdoba",
            "Córdoba",
            LocalDate.now().minusMonths(4));
    Patient ana2 =
        savePatient(
            "Ana",
            "Morales",
            "ana.morales@email.com",
            "ana456",
            45678901,
            "+54 11 0000-0004",
            "Belgrano",
            456,
            "Rosario",
            "Santa Fe",
            LocalDate.now().minusMonths(4));
    Patient pedro =
        savePatient(
            "Pedro",
            "Ruiz",
            "pedro.ruiz@email.com",
            "pedro789",
            56789012,
            "+54 11 0000-0005",
            "Mitre",
            789,
            "La Plata",
            "Buenos Aires",
            LocalDate.now().minusMonths(3));
    Patient laura =
        savePatient(
            "Laura",
            "Silva",
            "laura.silva@email.com",
            "laura789",
            67890123,
            "+54 11 0000-0006",
            "9 de Julio",
            321,
            "Mendoza",
            "Mendoza",
            LocalDate.now().minusMonths(3));
    Patient diego =
        savePatient(
            "Diego",
            "Torres",
            "diego.torres@email.com",
            "diego000",
            78901234,
            "+54 11 0000-0007",
            "Sarmiento",
            654,
            "CABA",
            "CABA",
            LocalDate.now().minusMonths(2));
    Patient sofia =
        savePatient(
            "Sofía",
            "Vega",
            "sofia.vega@email.com",
            "sofia000",
            89012345,
            "+54 11 0000-0008",
            "Maipú",
            987,
            "Mar del Plata",
            "Buenos Aires",
            LocalDate.now().minusMonths(2));
    Patient lucas =
        savePatient(
            "Lucas",
            "Herrera",
            "lucas.herrera@email.com",
            "lucas123",
            11223344,
            "+54 11 0000-0009",
            "Florida",
            200,
            "Vicente López",
            "Buenos Aires",
            LocalDate.now().minusMonths(1));
    Patient valeria =
        savePatient(
            "Valeria",
            "Castro",
            "valeria.castro@email.com",
            "vale456",
            55667788,
            "+54 11 0000-0010",
            "Lavalle",
            300,
            "CABA",
            "CABA",
            LocalDate.now().minusMonths(1));

    return Optional.of(
        new People(
            Map.of(
                "juan", juan,
                "mlopez", mlopez,
                "cgarcia", cgarcia,
                "ana2", ana2,
                "pedro", pedro,
                "laura", laura,
                "diego", diego,
                "sofia", sofia,
                "lucas", lucas,
                "valeria", valeria),
            Map.of("maria", maria, "carlos", carlos, "ana", ana, "luis", luis)));
  }

  private Specialty saveSpecialty(String name, String description) {
    return specialtyRepository
        .findByName(name)
        .orElseGet(
            () -> {
              Specialty s = new Specialty();
              s.setName(name);
              s.setDescription(description);
              return specialtyRepository.save(s);
            });
  }

  private Dentist saveDentist(
      String firstName,
      String lastName,
      String email,
      String rawPassword,
      int regNumber,
      List<Specialty> specialties) {
    Dentist d = new Dentist();
    d.setFirstName(firstName);
    d.setLastName(lastName);
    d.setEmail(email);
    d.setPassword(passwordEncoder.encode(rawPassword));
    d.setRole(Role.DENTIST);
    d.setRegistrationNumber(regNumber);
    d.getSpecialties().addAll(specialties);
    return dentistRepository.save(d);
  }

  private Patient savePatient(
      String firstName,
      String lastName,
      String email,
      String rawPassword,
      int cardIdentity,
      String phone,
      String street,
      int number,
      String location,
      String province,
      LocalDate admissionDate) {
    Address address = new Address();
    address.setStreet(street);
    address.setNumber(number);
    address.setLocation(location);
    address.setProvince(province);
    addressRepository.save(address);

    Patient p = new Patient();
    p.setFirstName(firstName);
    p.setLastName(lastName);
    p.setEmail(email);
    p.setPassword(passwordEncoder.encode(rawPassword));
    p.setRole(Role.PATIENT);
    p.setCardIdentity(cardIdentity);
    p.setPhone(phone);
    p.setAdmissionDate(admissionDate);
    p.setAddress(address);
    return patientRepository.save(p);
  }

  private void saveAppointments(Map<String, Patient> patients, Map<String, Dentist> dentists) {
    LocalDate today = LocalDate.now();
    for (DevAppointmentFixtures.AppointmentFixture fixture : DevAppointmentFixtures.CATALOG) {
      Dentist dentist = dentists.get(fixture.dentistKey());
      Appointment a = new Appointment();
      a.setPatient(patients.get(fixture.patientKey()));
      a.setDentist(dentist);
      a.setDate(DevAppointmentFixtures.dateFor(today, fixture.dayOffset()));
      a.setTime(LocalTime.parse(fixture.time()));
      a.setDescription(fixture.description());
      a.setStatus(fixture.status());
      assignTreatment(a, dentist, fixture.treatment());
      appointmentRepository.save(a);
    }
  }

  /**
   * Only a treatment the dentist performs with that duration. A catalogue that administration
   * changed may no longer offer it, and then the appointment stays without one.
   */
  private void assignTreatment(
      Appointment appointment, Dentist dentist, DevAppointmentFixtures.@Nullable Choice choice) {
    if (choice == null) {
      return;
    }
    dentist.getTreatments().stream()
        .filter(
            treatment ->
                treatment.getName().equals(choice.name())
                    && treatment.getSpecialty().getName().equals(choice.specialty())
                    && treatment.getDurations().contains(choice.minutes()))
        .findFirst()
        .ifPresent(
            treatment -> {
              appointment.setTreatment(treatment);
              appointment.setTreatmentName(treatment.getName());
              appointment.setDurationMinutes(choice.minutes());
            });
  }
}
