package com.dh.dentalClinicMVC.configuration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dh.dentalClinicMVC.entity.Appointment;
import com.dh.dentalClinicMVC.entity.AppointmentInterval;
import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.dh.dentalClinicMVC.repository.IAddressRepository;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.repository.ISpecialtyRepository;
import com.dh.dentalClinicMVC.repository.IUserRepository;
import com.dh.dentalClinicMVC.service.impl.AppointmentScheduleValidator;
import java.time.LocalDate;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@ActiveProfiles("dev")
@TestPropertySource(
    properties = {
      "spring.datasource.url=jdbc:h2:mem:data-initializer-seed-integration-test;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE",
      "spring.datasource.username=sa",
      "spring.datasource.password=sa",
      "spring.datasource.driver-class-name=org.h2.Driver",
      "spring.flyway.enabled=false",
      "spring.jpa.hibernate.ddl-auto=create-drop",
      "spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect",
      "spring.sql.init.mode=never",
      "app.jwt.secret=dGVzdFNlY3JldEtleUZvclRlc3RpbmdPbmx5MTIzNDU2Nzg="
    })
class DataInitializerSeedIntegrationTest {
  private static final SeedSnapshot EXPECTED =
      new SeedSnapshot(
          6,
          15,
          4,
          10,
          10,
          35,
          Map.of(
              AppointmentStatus.COMPLETED,
              15L,
              AppointmentStatus.CANCELLED,
              5L,
              AppointmentStatus.IN_PROGRESS,
              3L,
              AppointmentStatus.SCHEDULED,
              12L));

  @Autowired private DataInitializer dataInitializer;
  @Autowired private ISpecialtyRepository specialtyRepository;
  @Autowired private IUserRepository userRepository;
  @Autowired private IDentistRepository dentistRepository;
  @Autowired private IPatientRepository patientRepository;
  @Autowired private IAddressRepository addressRepository;
  @Autowired private IAppointmentRepository appointmentRepository;

  @Test
  void seedCreatesExpectedDataAndRerunIsIdempotent() throws Exception {
    SeedSnapshot initial = snapshot();

    assertEquals(EXPECTED, initial);

    dataInitializer.run(new DefaultApplicationArguments());

    assertEquals(initial, snapshot());
  }

  @Test
  @Transactional
  void seededAppointmentsCarryATreatmentOfTheirDentistWithoutOverlaps() {
    List<Appointment> appointments = appointmentRepository.findAll();

    List<Appointment> legacy = appointments.stream().filter(a -> a.getTreatment() == null).toList();
    assertEquals(
        List.of("Empaste de caries en premolar", "Limpieza dental semestral y fluorización"),
        legacy.stream().map(Appointment::getDescription).sorted().toList());
    for (Appointment appointment : legacy) {
      assertEquals(AppointmentStatus.COMPLETED, appointment.getStatus());
      assertTrue(appointment.getDate().isBefore(LocalDate.now()));
      assertNull(appointment.getTreatmentName());
      assertEquals(30, appointment.getDurationMinutes());
    }
    assertTrue(appointments.stream().anyMatch(a -> a.getDurationMinutes() == 45));
    assertTrue(appointments.stream().anyMatch(a -> a.getDurationMinutes() > 45));

    for (Appointment appointment : appointments) {
      var treatment = appointment.getTreatment();
      if (treatment != null) {
        assertEquals(treatment.getName(), appointment.getTreatmentName());
        assertTrue(treatment.getDurations().contains(appointment.getDurationMinutes()));
        assertTrue(appointment.getDentist().getTreatments().contains(treatment));
      }
      assertFalse(AppointmentScheduleValidator.isWeekend(appointment.getDate()));
      assertFalse(appointment.getTime().isBefore(AppointmentScheduleValidator.FIRST_START));
      assertFalse(
          appointment
              .getTime()
              .isAfter(AppointmentScheduleValidator.latestStart(appointment.getDurationMinutes())));
    }
    for (Appointment first : appointments) {
      for (Appointment second : appointments) {
        boolean shareSomeone =
            first.getDentist().equals(second.getDentist())
                || first.getPatient().equals(second.getPatient());
        if (first.getId() < second.getId()
            && shareSomeone
            && first.getDate().equals(second.getDate())
            && first.getStatus() != AppointmentStatus.CANCELLED
            && second.getStatus() != AppointmentStatus.CANCELLED) {
          assertFalse(
              new AppointmentInterval(first.getTime(), first.getDurationMinutes())
                  .overlaps(
                      new AppointmentInterval(second.getTime(), second.getDurationMinutes())));
        }
      }
    }
  }

  private SeedSnapshot snapshot() {
    Map<AppointmentStatus, Long> statuses =
        appointmentRepository.findAll().stream()
            .collect(
                Collectors.groupingBy(
                    Appointment::getStatus,
                    () -> new EnumMap<>(AppointmentStatus.class),
                    Collectors.counting()));
    return new SeedSnapshot(
        specialtyRepository.count(),
        userRepository.count(),
        dentistRepository.count(),
        patientRepository.count(),
        addressRepository.count(),
        appointmentRepository.count(),
        Map.copyOf(statuses));
  }

  private record SeedSnapshot(
      long specialties,
      long users,
      long dentists,
      long patients,
      long addresses,
      long appointments,
      Map<AppointmentStatus, Long> statuses) {}
}
