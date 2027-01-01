package com.dh.dentalClinicMVC.configuration;

import com.dh.dentalClinicMVC.entity.Address;
import com.dh.dentalClinicMVC.entity.Appointment;
import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.Specialty;
import com.dh.dentalClinicMVC.entity.Treatment;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.repository.IAddressRepository;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.repository.ISpecialtyRepository;
import com.dh.dentalClinicMVC.repository.ITreatmentRepository;
import com.dh.dentalClinicMVC.repository.IUserRepository;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.Set;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@Profile("e2e")
public class E2eDataInitializer implements ApplicationRunner {
  private static final String DENTIST_EMAIL = "e2e.dentist@dentalclinic.test";
  private static final String SPECIALTY = "E2E Especialidad";
  private static final String DIRECT_TREATMENT = "E2E Consulta";
  private static final String INDICATED_TREATMENT = "E2E Tratamiento";

  private final IUserRepository userRepository;
  private final IDentistRepository dentistRepository;
  private final IPatientRepository patientRepository;
  private final IAddressRepository addressRepository;
  private final IAppointmentRepository appointmentRepository;
  private final ISpecialtyRepository specialtyRepository;
  private final ITreatmentRepository treatmentRepository;
  private final PasswordEncoder passwordEncoder;
  private final E2eSeedProperties properties;

  public E2eDataInitializer(
      IUserRepository userRepository,
      IDentistRepository dentistRepository,
      IPatientRepository patientRepository,
      IAddressRepository addressRepository,
      IAppointmentRepository appointmentRepository,
      ISpecialtyRepository specialtyRepository,
      ITreatmentRepository treatmentRepository,
      PasswordEncoder passwordEncoder,
      E2eSeedProperties properties) {
    this.userRepository = userRepository;
    this.dentistRepository = dentistRepository;
    this.patientRepository = patientRepository;
    this.addressRepository = addressRepository;
    this.appointmentRepository = appointmentRepository;
    this.specialtyRepository = specialtyRepository;
    this.treatmentRepository = treatmentRepository;
    this.passwordEncoder = passwordEncoder;
    this.properties = properties;
  }

  @Override
  @Transactional
  public void run(ApplicationArguments args) {
    if (userRepository.findByEmail(properties.adminEmail()).isPresent()) {
      Dentist dentist = dentistRepository.findByEmail(DENTIST_EMAIL).orElseThrow();
      Treatment direct = seedCatalogue(dentist);
      if (appointmentRepository.count() == 0) {
        Patient patient = patientRepository.findByEmail(properties.nonAdminEmail()).orElseThrow();
        saveAppointment(patient, dentist, direct);
      }
      return;
    }

    User admin = new User();
    copyUser(admin, "E2E Admin", properties.adminEmail(), properties.adminPassword(), Role.ADMIN);
    userRepository.save(admin);

    Dentist dentist = new Dentist();
    copyUser(dentist, "E2E Dentist", DENTIST_EMAIL, properties.nonAdminPassword(), Role.DENTIST);
    dentist.setRegistrationNumber(99001);
    dentistRepository.save(dentist);

    Address address = new Address();
    address.setStreet("E2E Street");
    address.setNumber(1);
    address.setLocation("Test City");
    address.setProvince("Test Province");
    addressRepository.save(address);

    Patient patient = new Patient();
    copyUser(
        patient,
        "E2E Patient",
        properties.nonAdminEmail(),
        properties.nonAdminPassword(),
        Role.PATIENT);
    patient.setCardIdentity(99001);
    patient.setPhone("+54 11 0000-0099");
    patient.setAdmissionDate(LocalDate.of(2020, 1, 1));
    patient.setAddress(address);
    patientRepository.save(patient);

    saveAppointment(patient, dentist, seedCatalogue(dentist));
  }

  /**
   * Creates what is missing of the small E2E catalogue and returns its direct treatment. A
   * treatment that already exists is left as it is, so what a run changed is not undone.
   */
  private Treatment seedCatalogue(Dentist dentist) {
    Specialty specialty =
        specialtyRepository
            .findByName(SPECIALTY)
            .orElseGet(
                () -> {
                  Specialty created = new Specialty();
                  created.setName(SPECIALTY);
                  return specialtyRepository.save(created);
                });
    Treatment direct = seedTreatment(dentist, specialty, DIRECT_TREATMENT, true, Set.of(45));
    seedTreatment(dentist, specialty, INDICATED_TREATMENT, false, Set.of(60, 90));
    return direct;
  }

  private Treatment seedTreatment(
      Dentist dentist,
      Specialty specialty,
      String name,
      boolean directBooking,
      Set<Integer> durations) {
    return treatmentRepository.findCatalogue().stream()
        .filter(t -> t.getSpecialty().equals(specialty) && t.getName().equals(name))
        .findFirst()
        .orElseGet(
            () -> {
              Treatment treatment = new Treatment();
              treatment.setName(name);
              treatment.setSpecialty(specialty);
              treatment.setDirectBooking(directBooking);
              treatment.getDurations().addAll(durations);
              Treatment saved = treatmentRepository.save(treatment);
              dentist.getSpecialties().add(specialty);
              dentist.getTreatments().add(saved);
              return saved;
            });
  }

  private void saveAppointment(Patient patient, Dentist dentist, Treatment treatment) {
    Appointment appointment = new Appointment();
    appointment.setPatient(patient);
    appointment.setDentist(dentist);
    appointment.setDate(E2eProfileBoundary.nextUtcWeekday(LocalDate.now(ZoneOffset.UTC)));
    appointment.setTime(LocalTime.of(10, 0));
    appointment.setTreatment(treatment);
    appointment.setTreatmentName(treatment.getName());
    appointment.setDurationMinutes(treatment.getDurations().iterator().next());
    appointment.setDescription("E2E seeded appointment");
    appointment.setStatus(AppointmentStatus.SCHEDULED);
    appointmentRepository.save(appointment);
  }

  private void copyUser(User user, String firstName, String email, String password, Role role) {
    user.setFirstName(firstName);
    user.setLastName("User");
    user.setEmail(email);
    user.setPassword(passwordEncoder.encode(password));
    user.setRole(role);
  }
}
