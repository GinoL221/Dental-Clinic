package com.dh.dentalClinicMVC.integration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.slf4j.LoggerFactory;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import tools.jackson.databind.JsonNode;

/** Reception patient flows against the real MySQL collation and unique constraints. */
@ExtendWith(OutputCaptureExtension.class)
class MySqlReceptionPatientTest extends AbstractMySqlIntegrationTest {

  private static final String CONFLICT =
      "No se puede completar el alta con estos datos. Derivá a administración";

  @MockitoSpyBean(name = "IPatientRepository")
  private com.dh.dentalClinicMVC.repository.IPatientRepository spiedPatients;

  @Test
  void searchAndIdentificationIgnoreAccentsAndCase() throws Exception {
    String admin = seedAdminAndGetBearerToken("admin.accents@mysql.test");
    assertEquals(201, register(admin, "José", "Muñóz", 30111222, "jose@mysql.test").getStatus());

    JsonNode found = body(send(admin, "/search", "{\"firstName\":\"jos\",\"lastName\":\"MUNO\"}"));
    assertEquals(1, found.get("results").size());
    assertEquals("José", found.get("results").get(0).get("firstName").asString());

    MockHttpServletResponse identified =
        send(
            admin,
            "/identify",
            "{\"firstName\":\"jose\",\"lastName\":\"munoz\",\"cardIdentity\":30111222,"
                + "\"email\":\"JOSE@MYSQL.TEST\"}");
    assertEquals(200, identified.getStatus());
  }

  @Test
  void racingRegistrationsWithTheSameDniStoreOnePatient(CapturedOutput output) throws Exception {
    String admin = seedAdminAndGetBearerToken("admin.race.dni@mysql.test");
    // Both requests pass the duplicate pre-check before either one inserts.
    CyclicBarrier barrier = new CyclicBarrier(2);
    doAnswer(
            invocation -> {
              barrier.await(10, TimeUnit.SECONDS);
              return Optional.empty();
            })
        .when(spiedPatients)
        .findByCardIdentity(33444555);

    List<MockHttpServletResponse> responses;
    try (ExecutorService executor = Executors.newFixedThreadPool(2)) {
      List<CompletableFuture<MockHttpServletResponse>> calls =
          List.of("first@mysql.test", "second@mysql.test").stream()
              .map(
                  email ->
                      CompletableFuture.supplyAsync(
                          () -> registerUnchecked(admin, 33444555, email), executor))
              .toList();
      responses = calls.stream().map(CompletableFuture::join).toList();
    }

    assertEquals(
        List.of(201, 409),
        responses.stream().map(MockHttpServletResponse::getStatus).sorted().toList());
    MockHttpServletResponse rejected =
        responses.stream().filter(r -> r.getStatus() == 409).findFirst().orElseThrow();
    assertEquals("Recurso duplicado", body(rejected).get("error").asString());
    assertEquals(CONFLICT, body(rejected).get("message").asString());
    assertEquals(1, count("patients"));
    assertEquals(2, count("users"));
    // The database error quotes the value. Positive control: the capture does see the log.
    LoggerFactory.getLogger(getClass()).warn("capture check");
    assertTrue(output.getAll().contains("capture check"));
    assertFalse(output.getAll().contains("33444555"));
    // The test properties shadow the application ones, so check that those carry the setting too.
    assertTrue(
        Files.readString(Path.of("src/main/resources/application.properties"))
            .contains("logging.level.org.hibernate.orm.jdbc.error=OFF"));
  }

  @Test
  void racingRegistrationsWithCaseVariantsOfOneEmailStoreOnePatient() throws Exception {
    String admin = seedAdminAndGetBearerToken("admin.race.email@mysql.test");
    // Both requests pass the duplicate pre-checks before either one inserts.
    CyclicBarrier barrier = new CyclicBarrier(2);
    doAnswer(
            invocation -> {
              barrier.await(10, TimeUnit.SECONDS);
              return Optional.empty();
            })
        .when(spiedPatients)
        .findByCardIdentity(org.mockito.ArgumentMatchers.anyInt());

    List<MockHttpServletResponse> responses;
    try (ExecutorService executor = Executors.newFixedThreadPool(2)) {
      List<CompletableFuture<MockHttpServletResponse>> calls =
          List.of(
              CompletableFuture.supplyAsync(
                  () -> registerUnchecked(admin, 34000001, "Same.Person@mysql.test"), executor),
              CompletableFuture.supplyAsync(
                  () -> registerUnchecked(admin, 34000002, "same.person@MYSQL.test"), executor));
      responses = calls.stream().map(CompletableFuture::join).toList();
    }

    assertEquals(
        List.of(201, 409),
        responses.stream().map(MockHttpServletResponse::getStatus).sorted().toList());
    MockHttpServletResponse rejected =
        responses.stream().filter(r -> r.getStatus() == 409).findFirst().orElseThrow();
    assertEquals("Recurso duplicado", body(rejected).get("error").asString());
    assertEquals(CONFLICT, body(rejected).get("message").asString());
    assertEquals(1, count("patients"));
    assertEquals(2, count("users"));
  }

  private MockHttpServletResponse registerUnchecked(String admin, int dni, String email) {
    try {
      return register(admin, "Race", "Patient", dni, email);
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  private MockHttpServletResponse register(
      String admin, String firstName, String lastName, int dni, String email) throws Exception {
    return send(
        admin,
        "",
        ("{\"firstName\":\"%s\",\"lastName\":\"%s\",\"cardIdentity\":%d,\"email\":\"%s\","
                + "\"phone\":\"11 1234-5678\"}")
            .formatted(firstName, lastName, dni, email));
  }

  private MockHttpServletResponse send(String admin, String path, String json) throws Exception {
    return mockMvc
        .perform(
            post("/reception/patients" + path)
                .header("Authorization", admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json))
        .andReturn()
        .getResponse();
  }

  private JsonNode body(MockHttpServletResponse response) throws Exception {
    return objectMapper.readTree(
        response.getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
  }

  private int count(String table) {
    return jdbcTemplate.queryForObject("SELECT COUNT(*) FROM " + table, Integer.class);
  }
}
