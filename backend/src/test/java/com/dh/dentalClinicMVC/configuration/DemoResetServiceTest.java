package com.dh.dentalClinicMVC.configuration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.entity.Address;
import com.dh.dentalClinicMVC.entity.Appointment;
import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.repository.IAddressRepository;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.repository.ISpecialtyRepository;
import com.dh.dentalClinicMVC.repository.IUserRepository;
import com.dh.dentalClinicMVC.service.IDashboardSnapshotService;
import com.dh.dentalClinicMVC.service.ITreatmentService;
import java.time.LocalDate;
import java.time.LocalTime;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("prod")
@TestPropertySource(
    properties = {
      "spring.datasource.url=jdbc:h2:mem:demo-reset-service-test;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE",
      "spring.datasource.username=sa",
      "spring.datasource.password=sa",
      "spring.datasource.driver-class-name=org.h2.Driver",
      "spring.flyway.enabled=false",
      "spring.jpa.hibernate.ddl-auto=create-drop",
      "spring.sql.init.mode=never",
      "app.jwt.secret=testtesttesttesttesttesttesttesttesttesttest",
      "app.demo.enabled=true",
      "app.demo.reset.enabled=true",
      "app.demo.reset.cron=-"
    })
class DemoResetServiceTest {

  private static final String DEFAULT_CACHE_KEY = "default";

  @Autowired private ApplicationContext applicationContext;
  @Autowired private DemoResetService demoResetService;
  @Autowired private IDashboardSnapshotService dashboardSnapshotService;
  @Autowired private CacheManager cacheManager;
  @Autowired private IUserRepository userRepository;
  @Autowired private IDentistRepository dentistRepository;
  @Autowired private IPatientRepository patientRepository;
  @Autowired private IAddressRepository addressRepository;
  @Autowired private ISpecialtyRepository specialtyRepository;
  @Autowired private IAppointmentRepository appointmentRepository;
  @Autowired private PasswordEncoder passwordEncoder;
  @Autowired private JwtService jwtService;
  @Autowired private MockMvc mockMvc;
  @Autowired private JdbcTemplate jdbcTemplate;
  @Autowired private ITreatmentService treatmentService;
  @Autowired private PlatformTransactionManager transactionManager;

  @Test
  void resetAndRealReseedRollBackWithTheirOuterTransaction() {
    jdbcTemplate.update("INSERT INTO specialties (name) VALUES ('Rollback sentinel')");
    TransactionTemplate transaction = new TransactionTemplate(transactionManager);
    transaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    transaction.executeWithoutResult(
        status -> {
          demoResetService.resetDemoData();
          assertEquals(
              0,
              jdbcTemplate.queryForObject(
                  "SELECT COUNT(*) FROM specialties WHERE name = 'Rollback sentinel'",
                  Integer.class));
          assertEquals(35, appointmentRepository.count());
          status.setRollbackOnly();
        });
    assertEquals(
        1,
        jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM specialties WHERE name = 'Rollback sentinel'", Integer.class));
    jdbcTemplate.update("DELETE FROM specialties WHERE name = 'Rollback sentinel'");
  }

  @Test
  void resetRestoresCleanDemoDatasetEvictsDashboardCacheAndPreservesDemoAdminSession()
      throws Exception {
    assertEquals(1, applicationContext.getBeansOfType(DemoResetSchedulingConfig.class).size());
    assertEquals(1, applicationContext.getBeansOfType(DemoResetScheduler.class).size());
    assertEquals(1, applicationContext.getBeansOfType(DemoResetService.class).size());

    Cache cache = cacheManager.getCache("dashboardSnapshot");
    assertNotNull(cache, "dashboardSnapshot cache must be configured");
    cache.clear();
    dashboardSnapshotService.getDashboardSnapshot(null, null, null);
    assertNotNull(cache.get(DEFAULT_CACHE_KEY), "Cache must be populated before reset");

    // Mutate dataset: add visitor patient + extra appointment, and delete an existing appointment.
    Address visitorAddress = new Address();
    visitorAddress.setStreet("Visitor St");
    visitorAddress.setNumber(100);
    visitorAddress.setLocation("CABA");
    visitorAddress.setProvince("CABA");

    Patient visitor = new Patient();
    visitor.setFirstName("Visitor");
    visitor.setLastName("Temp");
    visitor.setEmail("visitor-temp@example.com");
    visitor.setPassword(passwordEncoder.encode("visitor123"));
    visitor.setRole(Role.PATIENT);
    visitor.setCardIdentity(99112233);
    visitor.setAdmissionDate(LocalDate.now());
    visitor.setAddress(visitorAddress);
    Patient savedVisitor = patientRepository.save(visitor);

    Dentist maria = dentistRepository.findByEmail("maria.gonzalez@dentalclinic.com").orElseThrow();
    Appointment extraAppointment = new Appointment();
    extraAppointment.setPatient(savedVisitor);
    extraAppointment.setDentist(maria);
    extraAppointment.setDate(LocalDate.now().plusDays(14));
    extraAppointment.setTime(LocalTime.of(10, 0));
    extraAppointment.setDescription("Visitor appointment");
    extraAppointment.setStatus(AppointmentStatus.SCHEDULED);
    appointmentRepository.save(extraAppointment);

    Appointment seededAppointment =
        appointmentRepository.findAll().stream()
            .filter(a -> !a.getId().equals(extraAppointment.getId()))
            .findFirst()
            .orElseThrow();
    appointmentRepository.deleteById(seededAppointment.getId());

    assertEquals(11, patientRepository.count());
    assertEquals(16, userRepository.count());

    // Catalogue rows referencing seeded rows must not stop the reset.
    Long specialtyId = specialtyRepository.findAll().getFirst().getId();
    jdbcTemplate.update(
        "INSERT INTO treatments (id, name, specialty_id, direct_booking, active)"
            + " VALUES (9999, 'Visitor treatment', ?, false, true)",
        specialtyId);
    jdbcTemplate.update(
        "INSERT INTO treatment_durations (treatment_id, minutes) VALUES (9999, 30)");
    jdbcTemplate.update(
        "INSERT INTO dentist_treatment (dentist_id, treatment_id) VALUES (?, 9999)", maria.getId());

    jdbcTemplate.update(
        "INSERT INTO appointment_events"
            + " (appointment_id, occurred_at, action, actor_email, actor_role, reason_changed)"
            + " VALUES (?, CURRENT_TIMESTAMP, 'DELETED', 'admin@dentalclinic.com', 'ADMIN', false)",
        seededAppointment.getId());
    jdbcTemplate.update(
        "INSERT INTO reception_identifications (account_id, patient_id, expires_at)"
            + " VALUES (1, 1, CURRENT_TIMESTAMP)");

    User demoAdminBefore = userRepository.findByEmail("admin@dentalclinic.com").orElseThrow();
    String adminToken = jwtService.generateToken(demoAdminBefore);

    demoResetService.resetDemoData();

    assertTrue(userRepository.findByEmail("visitor-temp@example.com").isEmpty());
    assertEquals(6, specialtyRepository.count());
    assertEquals(4, dentistRepository.count());
    assertEquals(10, patientRepository.count());
    assertEquals(15, userRepository.count());
    assertEquals(10, addressRepository.count());
    assertEquals(35, appointmentRepository.count());
    assertEquals(
        0, jdbcTemplate.queryForObject("SELECT COUNT(*) FROM appointment_events", Integer.class));
    assertEquals(
        0,
        jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM reception_identifications", Integer.class));
    // All but the two old demo appointments name their treatment again.
    assertEquals(
        33,
        appointmentRepository.findAll().stream().filter(a -> a.getTreatmentName() != null).count());
    // The visitor's treatment is gone and the demo catalogue is back.
    assertEquals(DemoCatalogueExpectation.ROWS, DemoCatalogueExpectation.rows(treatmentService));
    assertNull(cache.get(DEFAULT_CACHE_KEY), "dashboardSnapshot cache must be evicted after reset");

    mockMvc
        .perform(get("/auth/me").header("Authorization", "Bearer " + adminToken))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.email").value("admin@dentalclinic.com"));
  }
}
