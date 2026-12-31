package com.dh.dentalClinicMVC.integration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.dh.dentalClinicMVC.configuration.DemoModePolicy;
import com.dh.dentalClinicMVC.configuration.DemoResetProperties;
import com.dh.dentalClinicMVC.configuration.DemoResetService;
import com.dh.dentalClinicMVC.configuration.DemoSeedService;
import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.Specialty;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.ISpecialtyRepository;
import jakarta.persistence.EntityManager;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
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
import org.springframework.transaction.support.TransactionTemplate;

/** Competing catalogue writes against disposable MySQL 8.4. */
class MySqlTreatmentCatalogueConcurrencyTest extends AbstractMySqlIntegrationTest {

  private static final int ROUNDS = 10;

  @Autowired private IDentistRepository dentistRepository;
  @Autowired private ISpecialtyRepository specialtyRepository;
  @Autowired private PlatformTransactionManager transactionManager;
  @Autowired private EntityManager entityManager;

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
        new DemoResetService(entityManager, mock(DemoSeedService.class), policy, properties);

    try (var executor = Executors.newSingleThreadExecutor()) {
      Future<?> pending =
          new TransactionTemplate(transactionManager)
              .execute(
                  tx -> {
                    jdbcTemplate.queryForList("SELECT id FROM specialties FOR UPDATE");
                    Future<?> future =
                        executor.submit(
                            () ->
                                new TransactionTemplate(transactionManager)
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
