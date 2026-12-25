package com.dh.dentalClinicMVC.configuration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.doThrow;

import com.dh.dentalClinicMVC.entity.Address;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.repository.IUserRepository;
import com.dh.dentalClinicMVC.service.IDashboardSnapshotService;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

@SpringBootTest
@ActiveProfiles("prod")
@TestPropertySource(
    properties = {
      "spring.datasource.url=jdbc:h2:mem:demo-reset-rollback-test;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE",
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
class DemoResetRollbackTest {

  private static final String DEFAULT_CACHE_KEY = "default";

  @Autowired private DemoResetService demoResetService;
  @MockitoSpyBean private DemoSeedService demoSeedService;
  @Autowired private IDashboardSnapshotService dashboardSnapshotService;
  @Autowired private CacheManager cacheManager;
  @Autowired private IUserRepository userRepository;
  @Autowired private IPatientRepository patientRepository;
  @Autowired private IAppointmentRepository appointmentRepository;
  @Autowired private PasswordEncoder passwordEncoder;

  @Test
  void resetRollsBackAtomicallyAndPreservesCacheWhenReseedFails() {
    Address visitorAddress = new Address();
    visitorAddress.setStreet("Rollback St");
    visitorAddress.setNumber(200);
    visitorAddress.setLocation("CABA");
    visitorAddress.setProvince("CABA");

    Patient visitor = new Patient();
    visitor.setFirstName("Rollback");
    visitor.setLastName("Visitor");
    visitor.setEmail("rollback-visitor@example.com");
    visitor.setPassword(passwordEncoder.encode("visitor123"));
    visitor.setRole(Role.PATIENT);
    visitor.setCardIdentity(88776655);
    visitor.setAdmissionDate(LocalDate.now());
    visitor.setAddress(visitorAddress);
    patientRepository.save(visitor);

    Cache cache = cacheManager.getCache("dashboardSnapshot");
    assertNotNull(cache, "dashboardSnapshot cache must be configured");
    cache.clear();
    dashboardSnapshotService.getDashboardSnapshot(null, null, null);
    assertNotNull(cache.get(DEFAULT_CACHE_KEY), "Cache must be populated before failing reset");

    doThrow(new RuntimeException("simulated reseed failure")).when(demoSeedService).seedIfEmpty();

    assertThrows(RuntimeException.class, () -> demoResetService.resetDemoData());

    assertTrue(userRepository.findByEmail("rollback-visitor@example.com").isPresent());
    assertEquals(11, patientRepository.count());
    assertEquals(16, userRepository.count());
    assertEquals(35, appointmentRepository.count());
    assertNotNull(
        cache.get(DEFAULT_CACHE_KEY),
        "dashboardSnapshot cache must NOT be evicted when reset transaction rolls back");
  }
}
