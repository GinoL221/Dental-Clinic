package com.dh.dentalClinicMVC.integration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.AdditionalAnswers.delegatesTo;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.dh.dentalClinicMVC.configuration.DemoModePolicy;
import com.dh.dentalClinicMVC.configuration.DemoResetProperties;
import com.dh.dentalClinicMVC.configuration.DemoResetService;
import com.dh.dentalClinicMVC.configuration.DemoSeedService;
import com.dh.dentalClinicMVC.configuration.DemoTreatmentCatalogue;
import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.Specialty;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.repository.ISpecialtyRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionAttribute;
import org.springframework.transaction.support.TransactionTemplate;

/** Competing catalogue writes against disposable MySQL 8.4. */
class MySqlTreatmentCatalogueConcurrencyTest extends AbstractMySqlIntegrationTest {

  private static final int ROUNDS = 10;

  @Autowired private IDentistRepository dentistRepository;
  @Autowired private ISpecialtyRepository specialtyRepository;
  @Autowired private PlatformTransactionManager transactionManager;
  @Autowired private EntityManager entityManager;
  @Autowired private IPatientRepository patientRepository;
  @Autowired private DemoTreatmentCatalogue demoCatalogue;
  @Autowired private DemoSeedService demoSeedService;

  private String admin;
  private long specialty;

  @BeforeEach
  void seed() {
    admin = seedAdminAndGetBearerToken("admin@catalogue.test");
    Specialty entity = new Specialty();
    entity.setName("Ortodoncia");
    specialty = specialtyRepository.save(entity).getId();
  }

  @Test
  void demoSeedWaitsForSpecialtyRemovalAndDoesNotLinkIt() throws Exception {
    Dentist demo = new Dentist();
    demo.setFirstName("Maria");
    demo.setLastName("Demo");
    demo.setEmail("maria.gonzalez@dentalclinic.com");
    demo.setRole(Role.DENTIST);
    demo.setRegistrationNumber(9876);
    long id = dentistRepository.save(demo).getId();
    jdbcTemplate.update(
        "INSERT INTO dentist_specialty (dentist_id, specialty_id) VALUES (?, ?)", id, specialty);
    whileUncommitted(
        () -> {
          lockUser(id);
          jdbcTemplate.update(
              "DELETE FROM dentist_specialty WHERE dentist_id = ? AND specialty_id = ?",
              id,
              specialty);
        },
        () -> {
          new TransactionTemplate(transactionManager)
              .executeWithoutResult(tx -> demoCatalogue.seedIfEmpty());
          return true;
        });
    assertEquals(4, count("treatments"));
    assertEquals(0, count("dentist_treatment"));
  }

  @Test
  void demoResetWaitsForSeedWithoutLockInversion() throws Exception {
    Dentist demo = new Dentist();
    demo.setFirstName("Maria");
    demo.setLastName("Demo");
    demo.setEmail("maria.gonzalez@dentalclinic.com");
    demo.setRole(Role.DENTIST);
    demo.setRegistrationNumber(9876);
    long id = dentistRepository.save(demo).getId();
    jdbcTemplate.update(
        "INSERT INTO dentist_specialty (dentist_id, specialty_id) VALUES (?, ?)", id, specialty);
    DemoModePolicy policy = mock(DemoModePolicy.class);
    when(policy.isEnabled()).thenReturn(true);
    DemoResetProperties properties = mock(DemoResetProperties.class);
    when(properties.enabled()).thenReturn(true);
    CountDownLatch usersQuery = new CountDownLatch(1);
    DemoResetService reset =
        new DemoResetService(
            signallingUsersSweep(usersQuery),
            mock(DemoSeedService.class),
            policy,
            properties,
            transactionManager);
    try (var executor = Executors.newSingleThreadExecutor()) {
      Future<?> pending =
          new TransactionTemplate(transactionManager)
              .execute(
                  tx -> {
                    lockUser(id);
                    Future<?> future =
                        executor.submit(
                            () ->
                                resetTransaction()
                                    .executeWithoutResult(inner -> reset.resetDemoData()));
                    awaitSignal(usersQuery);
                    assertThrows(TimeoutException.class, () -> future.get(2, TimeUnit.SECONDS));
                    demoCatalogue.seedIfEmpty();
                    return future;
                  });
      pending.get(30, TimeUnit.SECONDS);
    }
    assertEquals(0, count("dentist_treatment"));
    assertEquals(0, count("treatments"));
  }

  @Test
  void resetWaitingForBookingParticipantsDoesNotBlockItsInsert() throws Exception {
    long dentist = dentist();
    long patient = patient(1);
    long treatment = directTreatment(dentist, 30, "Base");
    DemoModePolicy policy = mock(DemoModePolicy.class);
    when(policy.isEnabled()).thenReturn(true);
    DemoResetProperties properties = mock(DemoResetProperties.class);
    when(properties.enabled()).thenReturn(true);
    CountDownLatch usersQuery = new CountDownLatch(1);
    EntityManager observedEntityManager = signallingUsersSweep(usersQuery);
    DemoResetService reset =
        new DemoResetService(
            observedEntityManager,
            mock(DemoSeedService.class),
            policy,
            properties,
            transactionManager);
    try (var executor = Executors.newSingleThreadExecutor()) {
      Future<?> pending =
          new TransactionTemplate(transactionManager)
              .execute(
                  tx -> {
                    lockUser(Math.min(dentist, patient));
                    lockUser(Math.max(dentist, patient));
                    Future<?> future =
                        executor.submit(
                            () ->
                                resetTransaction()
                                    .executeWithoutResult(inner -> reset.resetDemoData()));
                    awaitSignal(usersQuery);
                    assertThrows(TimeoutException.class, () -> future.get(2, TimeUnit.SECONDS));
                    jdbcTemplate.queryForObject(
                        "SELECT id FROM treatments WHERE id = ? FOR UPDATE", Long.class, treatment);
                    jdbcTemplate.update(
                        "INSERT INTO appointments (dentist_id, patient_id, treatment_id,"
                            + " treatment_name, duration_minutes, date, time, status)"
                            + " VALUES (?, ?, ?, 'Base', 30, ?, '10:00:00', 'SCHEDULED')",
                        dentist,
                        patient,
                        treatment,
                        nextWeekday());
                    return future;
                  });
      pending.get(30, TimeUnit.SECONDS);
    }
    for (String table :
        List.of(
            "appointments",
            "dentist_treatment",
            "treatment_durations",
            "treatments",
            "dentist_specialty",
            "patients",
            "dentists",
            "users",
            "addresses",
            "specialties")) {
      assertEquals(0, count(table), table);
    }
  }

  @Test
  void resetReseedsRealDemoAfterSnapshot() {
    demoSeedService.seedIfEmpty();
    DemoModePolicy policy = mock(DemoModePolicy.class);
    when(policy.isEnabled()).thenReturn(true);
    DemoResetProperties properties = mock(DemoResetProperties.class);
    when(properties.enabled()).thenReturn(true);
    DemoResetService reset =
        new DemoResetService(
            entityManager, demoSeedService, policy, properties, transactionManager);
    resetTransaction().executeWithoutResult(tx -> reset.resetDemoData());
    assertEquals(15, count("users"));
    assertEquals(35, count("appointments"));
    assertTrue(count("treatments") > 0);
  }

  @Test
  void resetReseedsWhatAnotherTransactionDeletedWhileItWaited() throws Exception {
    demoSeedService.seedIfEmpty();
    // Seeded appointments name treatments. Removed up front, since the reset locks them first.
    jdbcTemplate.update("DELETE FROM appointments");
    DemoModePolicy policy = mock(DemoModePolicy.class);
    when(policy.isEnabled()).thenReturn(true);
    DemoResetProperties properties = mock(DemoResetProperties.class);
    when(properties.enabled()).thenReturn(true);
    CountDownLatch usersQuery = new CountDownLatch(1);
    DemoResetService reset =
        new DemoResetService(
            signallingUsersSweep(usersQuery),
            demoSeedService,
            policy,
            properties,
            transactionManager);
    try (var executor = Executors.newSingleThreadExecutor()) {
      Future<?> pending =
          new TransactionTemplate(transactionManager)
              .execute(
                  tx -> {
                    jdbcTemplate.queryForList("SELECT id FROM users ORDER BY id FOR UPDATE");
                    Future<?> future =
                        executor.submit(
                            () ->
                                resetTransaction()
                                    .executeWithoutResult(inner -> reset.resetDemoData()));
                    awaitSignal(usersQuery);
                    for (String table :
                        List.of("dentist_treatment", "treatment_durations", "treatments")) {
                      jdbcTemplate.update("DELETE FROM " + table);
                    }
                    return future;
                  });
      pending.get(30, TimeUnit.SECONDS);
    }
    assertEquals(15, count("users"));
    assertTrue(count("treatments") > 0, "the catalogue was seeded again");
    assertEquals(35, count("appointments"));
  }

  @Test
  void resetWaitsForNewSpecialtyAndTreatment() throws Exception {
    resetWaitsForNewParent(
        "specialties",
        () -> {
          jdbcTemplate.update(
              "INSERT INTO specialties (id, name) VALUES (900000, 'Race specialty')");
          jdbcTemplate.update(
              "INSERT INTO treatments (name, specialty_id, direct_booking, active)"
                  + " VALUES ('Race treatment', 900000, true, true)");
        },
        "SELECT COUNT(*) FROM treatments t JOIN specialties s ON t.specialty_id = s.id"
            + " WHERE s.id = 900000");
  }

  @Test
  void resetWaitsForNewUserAndPatient() throws Exception {
    resetWaitsForNewParent(
        "users",
        () -> {
          jdbcTemplate.update(
              "INSERT INTO users (id, user_type, email, role)"
                  + " VALUES (900000, 'Patient', 'race@catalogue.test', 'PATIENT')");
          jdbcTemplate.update(
              "INSERT INTO patients (id, card_identity, admission_date)"
                  + " VALUES (900000, 900000, CURRENT_DATE)");
        },
        "SELECT COUNT(*) FROM patients p JOIN users u ON p.id = u.id WHERE u.id = 900000");
  }

  /** Entity manager that signals when the reset reaches its users sweep. */
  private EntityManager signallingUsersSweep(CountDownLatch reached) {
    EntityManager observed = mock(EntityManager.class, delegatesTo(entityManager));
    doAnswer(
            invocation -> {
              Query query = entityManager.createNativeQuery(invocation.getArgument(0));
              Query wrapper = mock(Query.class, delegatesTo(query));
              doAnswer(
                      ignored -> {
                        reached.countDown();
                        return query.getResultList();
                      })
                  .when(wrapper)
                  .getResultList();
              return wrapper;
            })
        .when(observed)
        .createNativeQuery("SELECT id FROM users ORDER BY id FOR UPDATE");
    return observed;
  }

  private static void awaitSignal(CountDownLatch signal) {
    try {
      assertTrue(signal.await(10, TimeUnit.SECONDS), "reset reached users");
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException(e);
    }
  }

  private void resetWaitsForNewParent(String table, Runnable write, String check) throws Exception {
    DemoModePolicy policy = mock(DemoModePolicy.class);
    when(policy.isEnabled()).thenReturn(true);
    DemoResetProperties properties = mock(DemoResetProperties.class);
    when(properties.enabled()).thenReturn(true);
    CountDownLatch reached = new CountDownLatch(1);
    CountDownLatch resume = new CountDownLatch(1);
    EntityManager observed = mock(EntityManager.class, delegatesTo(entityManager));
    doAnswer(
            invocation -> {
              Query query = entityManager.createNativeQuery(invocation.getArgument(0));
              Query wrapper = mock(Query.class, delegatesTo(query));
              doAnswer(
                      ignored -> {
                        reached.countDown();
                        if (!resume.await(15, TimeUnit.SECONDS)) {
                          throw new IllegalStateException("Reset pause timed out");
                        }
                        return query.executeUpdate();
                      })
                  .when(wrapper)
                  .executeUpdate();
              return wrapper;
            })
        .when(observed)
        .createNativeQuery("DELETE FROM " + table);
    DemoResetService reset =
        new DemoResetService(
            observed, mock(DemoSeedService.class), policy, properties, transactionManager);
    try (var executor = Executors.newFixedThreadPool(2)) {
      Future<?> resetting =
          executor.submit(
              () -> resetTransaction().executeWithoutResult(tx -> reset.resetDemoData()));
      try {
        assertTrue(reached.await(10, TimeUnit.SECONDS), "reset reached parent delete");
        CountDownLatch started = new CountDownLatch(1);
        Future<?> writer =
            executor.submit(
                () ->
                    new TransactionTemplate(transactionManager)
                        .executeWithoutResult(
                            tx -> {
                              started.countDown();
                              write.run();
                            }));
        assertTrue(started.await(10, TimeUnit.SECONDS));
        assertThrows(TimeoutException.class, () -> writer.get(2, TimeUnit.SECONDS));
        resume.countDown();
        resetting.get(30, TimeUnit.SECONDS);
        writer.get(30, TimeUnit.SECONDS);
        assertEquals(1, jdbcTemplate.queryForObject(check, Integer.class));
      } finally {
        resume.countDown();
      }
    }
  }

  @Test
  void bookingWaitsForDeactivationAndRejectsTheFreshState() throws Exception {
    long dentist = dentist();
    long patient = patient(1);
    long treatment = directTreatment(dentist, 30, "Base");
    MockHttpServletResponse result =
        whileUncommitted(
            () ->
                jdbcTemplate.update("UPDATE treatments SET active = false WHERE id = ?", treatment),
            () -> send(book(dentist, patient, treatment, 30, "10:00")));
    assertEquals(409, result.getStatus());
    assertEquals(
        "La prestación está desactivada. Elegí otra prestación.",
        objectMapper.readTree(result.getContentAsByteArray()).get("message").asString());
    assertEquals(0, count("appointments"));
  }

  @Test
  void bookingWaitsForDurationChangeAndRejectsTheFreshState() throws Exception {
    long dentist = dentist();
    long patient = patient(1);
    long treatment = directTreatment(dentist, 30, "Base");
    MockHttpServletResponse result =
        whileUncommitted(
            () -> {
              jdbcTemplate.queryForObject(
                  "SELECT id FROM treatments WHERE id = ? FOR UPDATE", Long.class, treatment);
              jdbcTemplate.update(
                  "UPDATE treatment_durations SET minutes = 60 WHERE treatment_id = ?", treatment);
            },
            () -> send(book(dentist, patient, treatment, 30, "10:00")));
    assertEquals(400, result.getStatus());
    assertEquals(
        "La duración elegida no está disponible para esta prestación.",
        objectMapper.readTree(result.getContentAsByteArray()).get("message").asString());
    assertEquals(0, count("appointments"));
  }

  @Test
  void bookingAgainstDeactivationHasOnlyCommittedOutcomes() throws Exception {
    long dentist = dentist();
    long patient = patient(1);
    long treatment = directTreatment(dentist, 30, "Base");
    for (int round = 0; round < 5; round++) {
      List<MockHttpServletResponse> results =
          together(
              () -> send(book(dentist, patient, treatment, 30, "10:00")),
              () -> send(editTreatment(treatment, "Base", 30, false)));
      assertEquals(200, results.get(1).getStatus());
      int status = results.get(0).getStatus();
      assertTrue(status == 201 || status == 409, "booking status " + status);
      if (status == 201) {
        assertEquals(
            "Base|30",
            jdbcTemplate.queryForObject(
                "SELECT CONCAT(treatment_name, '|', duration_minutes) FROM appointments",
                String.class));
      } else {
        assertEquals(
            "La prestación está desactivada. Elegí otra prestación.",
            objectMapper
                .readTree(results.get(0).getContentAsByteArray())
                .get("message")
                .asString());
        assertEquals(0, count("appointments"));
      }
      jdbcTemplate.update("DELETE FROM appointments");
      jdbcTemplate.update("UPDATE treatments SET active = true WHERE id = ?", treatment);
    }
  }

  @Test
  void bookingAgainstDurationChangeHasOnlyCommittedOutcomes() throws Exception {
    long dentist = dentist();
    long patient = patient(1);
    long treatment = directTreatment(dentist, 30, "Base");
    for (int round = 0; round < 5; round++) {
      List<MockHttpServletResponse> results =
          together(
              () -> send(book(dentist, patient, treatment, 30, "10:00")),
              () -> send(editTreatment(treatment, "Base", 60, true)));
      assertEquals(200, results.get(1).getStatus());
      int status = results.get(0).getStatus();
      assertTrue(status == 201 || status == 400, "booking status " + status);
      if (status == 201) {
        assertEquals(
            "Base|30",
            jdbcTemplate.queryForObject(
                "SELECT CONCAT(treatment_name, '|', duration_minutes) FROM appointments",
                String.class));
      } else {
        assertEquals(
            "La duración elegida no está disponible para esta prestación.",
            objectMapper
                .readTree(results.get(0).getContentAsByteArray())
                .get("message")
                .asString());
        assertEquals(0, count("appointments"));
      }
      jdbcTemplate.update("DELETE FROM appointments");
      jdbcTemplate.update(
          "UPDATE treatment_durations SET minutes = 30 WHERE treatment_id = ?", treatment);
    }
  }

  @Test
  void simultaneousDifferentStartsAndDurationsHaveOneIntervalWinner() throws Exception {
    long dentist = dentist();
    long firstPatient = patient(1);
    long secondPatient = patient(2);
    long longTreatment = directTreatment(dentist, 90, "Long");
    long shortTreatment = directTreatment(dentist, 45, "Short");
    for (int round = 0; round < 5; round++) {
      List<MockHttpServletResponse> results =
          together(
              () -> send(book(dentist, firstPatient, longTreatment, 90, "10:00")),
              () -> send(book(dentist, secondPatient, shortTreatment, 45, "11:00")));
      assertEquals(List.of(201, 409), sortedStatuses(results));
      MockHttpServletResponse winner =
          results.stream().filter(r -> r.getStatus() == 201).findFirst().orElseThrow();
      MockHttpServletResponse loser =
          results.stream().filter(r -> r.getStatus() == 409).findFirst().orElseThrow();
      assertEquals(
          "El odontólogo ya tiene un turno en esa fecha y hora",
          objectMapper.readTree(loser.getContentAsByteArray()).get("message").asString());
      var json = objectMapper.readTree(winner.getContentAsByteArray());
      assertEquals(
          json.get("treatmentName").asString() + "|" + json.get("durationMinutes").asInt(),
          jdbcTemplate.queryForObject(
              "SELECT CONCAT(treatment_name, '|', duration_minutes) FROM appointments",
              String.class));
      assertEquals(1, count("appointments"));
      jdbcTemplate.update("DELETE FROM appointments");
    }
  }

  private long patient(int number) {
    Patient patient = new Patient();
    patient.setFirstName("Patient");
    patient.setLastName("Race");
    patient.setEmail("patient" + number + "@catalogue.test");
    patient.setRole(Role.PATIENT);
    patient.setCardIdentity(number);
    patient.setAdmissionDate(LocalDate.now());
    return patientRepository.save(patient).getId();
  }

  private long directTreatment(long dentist, int minutes, String name) {
    jdbcTemplate.update(
        "INSERT INTO treatments (name, specialty_id, direct_booking, active) VALUES (?, ?, true, true)",
        name,
        specialty);
    Long id = jdbcTemplate.queryForObject("SELECT MAX(id) FROM treatments", Long.class);
    jdbcTemplate.update(
        "INSERT INTO treatment_durations (treatment_id, minutes) VALUES (?, ?)", id, minutes);
    jdbcTemplate.update(
        "INSERT IGNORE INTO dentist_specialty (dentist_id, specialty_id) VALUES (?, ?)",
        dentist,
        specialty);
    jdbcTemplate.update(
        "INSERT INTO dentist_treatment (dentist_id, treatment_id) VALUES (?, ?)", dentist, id);
    return id;
  }

  private MockHttpServletRequestBuilder book(
      long dentist, long patient, long treatment, int duration, String time) {
    return post("/appointments")
        .header(HttpHeaders.AUTHORIZATION, admin)
        .contentType(MediaType.APPLICATION_JSON)
        .content(
            "{\"dentistId\":%d,\"patientId\":%d,\"treatmentId\":%d,\"durationMinutes\":%d,\"date\":\"%s\",\"time\":\"%s\"}"
                .formatted(dentist, patient, treatment, duration, nextWeekday(), time));
  }

  private MockHttpServletRequestBuilder editTreatment(
      long treatment, String name, int duration, boolean active) {
    return put("/treatments/{id}", treatment)
        .header(HttpHeaders.AUTHORIZATION, admin)
        .contentType(MediaType.APPLICATION_JSON)
        .content(
            "{\"name\":\"%s\",\"durations\":[%d],\"directBooking\":true,\"active\":%s}"
                .formatted(name, duration, active));
  }

  @Test
  void simultaneousCreationsWithOneNameStoreOneTreatment() throws Exception {
    for (int round = 0; round < ROUNDS; round++) {
      List<MockHttpServletResponse> responses =
          together(() -> send(create("Control")), () -> send(create("control")));

      assertEquals(List.of(201, 409), sortedStatuses(responses));
      for (MockHttpServletResponse response : responses) {
        if (response.getStatus() == 409) {
          assertEquals(
              "Ya existe una prestación con ese nombre en la especialidad. Usá otro nombre o editá"
                  + " la existente, aunque esté desactivada",
              objectMapper.readTree(response.getContentAsByteArray()).get("message").asString());
        }
      }
      assertEquals(1, count("treatments"));
      jdbcTemplate.update("DELETE FROM treatment_durations");
      jdbcTemplate.update("DELETE FROM treatments");
    }
  }

  @Test
  void simultaneousRenamesToOneNameKeepItOnOneTreatment() throws Exception {
    for (int round = 0; round < ROUNDS; round++) {
      storedTreatment(1, "First");
      storedTreatment(2, "Second");

      List<MockHttpServletResponse> responses =
          together(() -> send(rename(1, "Control")), () -> send(rename(2, "control")));

      assertEquals(List.of(200, 409), sortedStatuses(responses));
      assertDuplicateName(responses);
      assertEquals(1, countNamed("control"));
      jdbcTemplate.update("DELETE FROM treatment_durations");
      jdbcTemplate.update("DELETE FROM treatments");
    }
  }

  @Test
  void renamingAndCreatingWithOneNameTogetherStoreItOnce() throws Exception {
    for (int round = 0; round < ROUNDS; round++) {
      storedTreatment(1, "First");

      List<MockHttpServletResponse> responses =
          together(() -> send(rename(1, "Control")), () -> send(create("control")));

      List<Integer> answers = responses.stream().map(MockHttpServletResponse::getStatus).toList();
      assertTrue(
          answers.equals(List.of(200, 409)) || answers.equals(List.of(409, 201)),
          () -> "rename and creation answered " + answers);
      assertDuplicateName(responses);
      assertEquals(1, countNamed("control"));
      jdbcTemplate.update("DELETE FROM treatment_durations");
      jdbcTemplate.update("DELETE FROM treatments");
    }
  }

  @Test
  void renamingWhileTheNameIsBeingTakenConflicts() throws Exception {
    storedTreatment(1, "First");

    MockHttpServletResponse response =
        whileUncommitted(() -> storedTreatment(2, "Control"), () -> send(rename(1, "Control")));

    assertEquals(409, response.getStatus());
    assertDuplicateName(List.of(response));
    assertEquals(1, countNamed("control"));
  }

  @Test
  void enablingAndUnassigningTogetherNeverLeaveAnEnabledTreatmentWithoutItsSpecialty()
      throws Exception {
    long dentist = dentist();
    long treatment = storedTreatment();

    for (int round = 0; round < ROUNDS; round++) {
      jdbcTemplate.update("INSERT INTO dentist_specialty VALUES (?, ?)", dentist, specialty);

      List<MockHttpServletResponse> responses =
          together(
              () -> send(enable(treatment, dentist)), () -> send(unassign(dentist, specialty)));

      assertEquals(List.of(204, 409), sortedStatuses(responses));
      assertEquals(count("dentist_specialty"), count("dentist_treatment"));
      jdbcTemplate.update("DELETE FROM dentist_treatment");
      jdbcTemplate.update("DELETE FROM dentist_specialty");
    }
  }

  @Test
  void enablingWaitsForAnUnassignmentAndThenRefuses() throws Exception {
    long dentist = dentist();
    long treatment = storedTreatment();
    jdbcTemplate.update("INSERT INTO dentist_specialty VALUES (?, ?)", dentist, specialty);

    MockHttpServletResponse response =
        whileUncommitted(
            () -> {
              lockUser(dentist);
              jdbcTemplate.update("DELETE FROM dentist_specialty");
            },
            () -> send(enable(treatment, dentist)));

    assertEquals(409, response.getStatus());
    assertEquals(0, count("dentist_treatment"));
  }

  @Test
  void unassigningWaitsForAnEnablementAndThenRefuses() throws Exception {
    long dentist = dentist();
    long treatment = storedTreatment();
    jdbcTemplate.update("INSERT INTO dentist_specialty VALUES (?, ?)", dentist, specialty);

    MockHttpServletResponse response =
        whileUncommitted(
            () -> {
              lockUser(dentist);
              jdbcTemplate.update(
                  "INSERT INTO dentist_treatment (dentist_id, treatment_id) VALUES (?, ?)",
                  dentist,
                  treatment);
            },
            () -> send(unassign(dentist, specialty)));

    assertEquals(409, response.getStatus());
    assertEquals(1, count("dentist_specialty"));
  }

  @Test
  void deletingADentistWhileEnablingThemNeverFails() throws Exception {
    long treatment = storedTreatment();

    for (int round = 0; round < ROUNDS; round++) {
      long dentist = dentist();
      jdbcTemplate.update("INSERT INTO dentist_specialty VALUES (?, ?)", dentist, specialty);

      List<MockHttpServletResponse> responses =
          together(
              () -> send(enable(treatment, dentist)),
              () ->
                  send(delete("/dentists/{id}", dentist).header(HttpHeaders.AUTHORIZATION, admin)));

      // Enabled just before the deletion, or the dentist was already gone.
      assertTrue(List.of(204, 404).contains(responses.get(0).getStatus()));
      assertEquals(204, responses.get(1).getStatus());
      assertEquals(0, count("dentists"));
      assertEquals(0, count("dentist_treatment"));
    }
  }

  @Test
  void creatingWhileTheSpecialtyIsBeingDeletedNoLongerFindsIt() throws Exception {
    MockHttpServletResponse response =
        whileUncommitted(
            () -> jdbcTemplate.update("DELETE FROM specialties"), () -> send(create("Control")));

    assertEquals(404, response.getStatus());
    assertEquals(0, count("treatments"));
  }

  @Test
  void creatingAnswersTheSpecialtyNameSavedMeanwhile() throws Exception {
    MockHttpServletResponse response =
        whileUncommitted(
            () -> jdbcTemplate.update("UPDATE specialties SET name = 'Renamed'"),
            () -> send(create("Control")));

    assertEquals(201, response.getStatus());
    assertEquals(
        "Renamed",
        objectMapper
            .readTree(response.getContentAsByteArray())
            .get("specialty")
            .get("name")
            .asString());
  }

  @Test
  void theDemoResetWaitsForAnEditInsteadOfDeadlocking() throws Exception {
    storedTreatment();
    DemoModePolicy policy = mock(DemoModePolicy.class);
    when(policy.isEnabled()).thenReturn(true);
    DemoResetProperties properties = mock(DemoResetProperties.class);
    when(properties.enabled()).thenReturn(true);
    DemoResetService reset =
        new DemoResetService(
            entityManager, mock(DemoSeedService.class), policy, properties, transactionManager);

    try (var executor = Executors.newSingleThreadExecutor()) {
      Future<?> pending =
          new TransactionTemplate(transactionManager)
              .execute(
                  tx -> {
                    jdbcTemplate.queryForList("SELECT id FROM specialties FOR UPDATE");
                    Future<?> future =
                        executor.submit(
                            () ->
                                resetTransaction()
                                    .executeWithoutResult(inner -> reset.resetDemoData()));
                    assertThrows(TimeoutException.class, () -> future.get(2, TimeUnit.SECONDS));
                    // An edit takes the treatment after its specialty.
                    jdbcTemplate.queryForList("SELECT id FROM treatments FOR UPDATE");
                    return future;
                  });
      pending.get(30, TimeUnit.SECONDS);
    }
    assertEquals(0, count("treatments"));
  }

  @Test
  void deletingTheSpecialtyWhileATreatmentIsBeingCreatedConflicts() throws Exception {
    MockHttpServletResponse response =
        whileUncommitted(
            this::storedTreatment,
            () ->
                send(
                    delete("/specialties/{id}", specialty)
                        .header(HttpHeaders.AUTHORIZATION, admin)));

    assertSpecialtyRace(response);
    assertEquals(1, count("specialties"));
  }

  @Test
  void theNameIsUniqueWithoutRegardToAccents() throws Exception {
    assertEquals(201, send(create("Extracción")).getStatus());
    assertEquals(409, send(create("extraccion")).getStatus());
  }

  private void assertDuplicateName(List<MockHttpServletResponse> responses) throws Exception {
    for (MockHttpServletResponse response : responses) {
      if (response.getStatus() == 409) {
        assertEquals(
            "Ya existe una prestación con ese nombre en la especialidad. Usá otro nombre o editá la"
                + " existente, aunque esté desactivada",
            objectMapper.readTree(response.getContentAsByteArray()).get("message").asString());
      }
    }
  }

  private MockHttpServletRequestBuilder rename(long treatment, String name) {
    return put("/treatments/{id}", treatment)
        .header(HttpHeaders.AUTHORIZATION, admin)
        .contentType(MediaType.APPLICATION_JSON)
        .content(
            "{\"name\":\"%s\",\"durations\":[30],\"directBooking\":false,\"active\":true}"
                .formatted(name));
  }

  private void storedTreatment(long id, String name) {
    jdbcTemplate.update(
        "INSERT INTO treatments (id, name, specialty_id, direct_booking) VALUES (?, ?, ?, false)",
        id,
        name,
        specialty);
  }

  private int countNamed(String name) {
    return jdbcTemplate.queryForObject(
        "SELECT COUNT(*) FROM treatments WHERE name = ?", Integer.class, name);
  }

  private void assertSpecialtyRace(MockHttpServletResponse response) throws Exception {
    assertEquals(409, response.getStatus());
    assertEquals(
        "La especialidad y sus prestaciones cambiaron mientras se guardaba. Actualizá la pantalla y"
            + " volvé a intentar",
        objectMapper.readTree(response.getContentAsByteArray()).get("message").asString());
  }

  private MockHttpServletRequestBuilder create(String name) {
    return post("/treatments")
        .header(HttpHeaders.AUTHORIZATION, admin)
        .contentType(MediaType.APPLICATION_JSON)
        .content(
            "{\"name\":\"%s\",\"specialtyId\":%d,\"durations\":[30],\"directBooking\":false}"
                .formatted(name, specialty));
  }

  private MockHttpServletRequestBuilder enable(long treatment, long dentist) {
    return put("/treatments/{id}/dentists/{dentistId}", treatment, dentist)
        .header(HttpHeaders.AUTHORIZATION, admin);
  }

  private MockHttpServletRequestBuilder unassign(long dentist, long specialtyId) {
    return delete("/specialties/dentists/{d}/specialties/{s}", dentist, specialtyId)
        .header(HttpHeaders.AUTHORIZATION, admin);
  }

  private MockHttpServletResponse send(MockHttpServletRequestBuilder call) throws Exception {
    return mockMvc.perform(call).andReturn().getResponse();
  }

  private static List<Integer> sortedStatuses(List<MockHttpServletResponse> responses) {
    return responses.stream().map(MockHttpServletResponse::getStatus).sorted().toList();
  }

  private <T> List<T> together(Callable<T> first, Callable<T> second) throws Exception {
    CyclicBarrier barrier = new CyclicBarrier(2);
    List<T> results = new ArrayList<>();
    try (var executor = Executors.newFixedThreadPool(2)) {
      List<Future<T>> futures = new ArrayList<>();
      for (Callable<T> task : List.of(first, second)) {
        futures.add(
            executor.submit(
                () -> {
                  barrier.await(10, TimeUnit.SECONDS);
                  return task.call();
                }));
      }
      for (Future<T> future : futures) {
        results.add(future.get(30, TimeUnit.SECONDS));
      }
    }
    return results;
  }

  /** Runs the competitor while the other write is uncommitted; it must wait for the commit. */
  private <T> T whileUncommitted(Runnable uncommittedWrite, Callable<T> competitor)
      throws InterruptedException, ExecutionException, TimeoutException {
    try (var executor = Executors.newSingleThreadExecutor()) {
      Future<T> pending =
          new TransactionTemplate(transactionManager)
              .execute(
                  tx -> {
                    uncommittedWrite.run();
                    Future<T> future = executor.submit(competitor);
                    assertThrows(TimeoutException.class, () -> future.get(2, TimeUnit.SECONDS));
                    return future;
                  });
      return pending.get(30, TimeUnit.SECONDS);
    }
  }

  private TransactionTemplate resetTransaction() {
    try {
      TransactionAttribute attribute =
          new AnnotationTransactionAttributeSource()
              .getTransactionAttribute(
                  DemoResetService.class.getMethod("resetDemoData"), DemoResetService.class);
      if (attribute == null) {
        throw new IllegalStateException("Reset transaction metadata is missing");
      }
      return new TransactionTemplate(transactionManager, attribute);
    } catch (NoSuchMethodException e) {
      throw new IllegalStateException(e);
    }
  }

  private void lockUser(long id) {
    jdbcTemplate.queryForObject("SELECT id FROM users WHERE id = ? FOR UPDATE", Long.class, id);
  }

  private long storedTreatment() {
    jdbcTemplate.update(
        "INSERT INTO treatments (id, name, specialty_id, direct_booking) VALUES (1, 'Base', ?,"
            + " false)",
        specialty);
    return 1;
  }

  private long dentist() {
    Dentist dentist = new Dentist();
    dentist.setFirstName("Dr");
    dentist.setLastName("Race");
    dentist.setEmail("dentist@catalogue.test");
    dentist.setRole(Role.DENTIST);
    dentist.setRegistrationNumber(1);
    return dentistRepository.save(dentist).getId();
  }

  private int count(String table) {
    return jdbcTemplate.queryForObject("SELECT COUNT(*) FROM " + table, Integer.class);
  }
}
