package com.dh.dentalClinicMVC.integration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.util.List;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import tools.jackson.databind.JsonNode;

/** Duplicate reception emails against the real MySQL collation and unique constraint. */
class MySqlReceptionistDuplicateEmailTest extends AbstractMySqlIntegrationTest {

  @MockitoSpyBean(name = "IUserRepository")
  private com.dh.dentalClinicMVC.repository.IUserRepository spiedUsers;

  @Test
  void caseVariantOfAnExistingEmailIsRejected() throws Exception {
    String admin = seedAdminAndGetBearerToken("admin.case@mysql.test");

    assertEquals(201, create(admin, "rita@mysql.test").getStatus());
    assertDuplicate(create(admin, "RITA@mysql.test"));

    assertEquals(2, countUsers());
  }

  @Test
  void racingRequestsStoreOneAccountAndReportTheOtherAsDuplicate() throws Exception {
    String admin = seedAdminAndGetBearerToken("admin.race@mysql.test");
    // Both requests pass the duplicate pre-check before either one inserts.
    CyclicBarrier barrier = new CyclicBarrier(2);
    doAnswer(
            invocation -> {
              barrier.await(10, TimeUnit.SECONDS);
              return Optional.empty();
            })
        .when(spiedUsers)
        .findByEmail("race@mysql.test");

    List<MockHttpServletResponse> responses;
    try (ExecutorService executor = Executors.newFixedThreadPool(2)) {
      List<CompletableFuture<MockHttpServletResponse>> calls =
          List.of(
              CompletableFuture.supplyAsync(() -> createUnchecked(admin), executor),
              CompletableFuture.supplyAsync(() -> createUnchecked(admin), executor));
      responses = calls.stream().map(CompletableFuture::join).toList();
    }

    assertEquals(
        List.of(201, 409),
        responses.stream().map(MockHttpServletResponse::getStatus).sorted().toList());
    assertDuplicate(responses.stream().filter(r -> r.getStatus() == 409).findFirst().orElseThrow());
    assertEquals(2, countUsers());
  }

  private MockHttpServletResponse createUnchecked(String admin) {
    try {
      return create(admin, "race@mysql.test");
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  private MockHttpServletResponse create(String admin, String email) throws Exception {
    return mockMvc
        .perform(
            post("/receptionists")
                .header("Authorization", admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"firstName\":\"Rita\",\"lastName\":\"Sol\",\"email\":\"%s\"}"
                        .formatted(email)))
        .andReturn()
        .getResponse();
  }

  private void assertDuplicate(MockHttpServletResponse response) throws Exception {
    assertEquals(409, response.getStatus());
    JsonNode body = objectMapper.readTree(response.getContentAsString());
    assertEquals("Recurso duplicado", body.get("error").asString());
    assertEquals("El email ya está registrado", body.get("message").asString());
  }

  private int countUsers() {
    return jdbcTemplate.queryForObject("SELECT COUNT(*) FROM users", Integer.class);
  }
}
