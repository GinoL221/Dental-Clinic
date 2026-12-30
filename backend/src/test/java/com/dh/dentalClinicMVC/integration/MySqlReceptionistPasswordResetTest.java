package com.dh.dentalClinicMVC.integration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.service.impl.UserPasswordPolicy;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/** Password resets that overlap another write of the same account, on real MySQL. */
class MySqlReceptionistPasswordResetTest extends AbstractMySqlIntegrationTest {

  private static final String OLD_PASSWORD = "Secret123!";

  @MockitoSpyBean private UserPasswordPolicy spiedPolicy;

  @Test
  void ofTwoOverlappingResetsOneReturnsTheWorkingPasswordAndTheOtherIsTold() throws Exception {
    String admin = seedAdminAndGetBearerToken("admin.reset@mysql.test");
    User rita = seedReceptionist();
    // Both requests have read the account before either one writes it.
    CyclicBarrier barrier = new CyclicBarrier(2);
    doAnswer(
            invocation -> {
              barrier.await(10, TimeUnit.SECONDS);
              return invocation.callRealMethod();
            })
        .when(spiedPolicy)
        .generateSecureTemporaryPassword();

    List<MockHttpServletResponse> responses;
    try (ExecutorService executor = Executors.newFixedThreadPool(2)) {
      List<CompletableFuture<MockHttpServletResponse>> calls =
          List.of(
              CompletableFuture.supplyAsync(() -> reset(admin, rita.getId()), executor),
              CompletableFuture.supplyAsync(() -> reset(admin, rita.getId()), executor));
      responses = calls.stream().map(CompletableFuture::join).toList();
    }

    assertEquals(
        List.of(200, 409),
        responses.stream().map(MockHttpServletResponse::getStatus).sorted().toList());
    for (MockHttpServletResponse response : responses) {
      if (response.getStatus() == 200) {
        String temporary =
            objectMapper
                .readTree(response.getContentAsString())
                .get("temporaryPassword")
                .asString();
        assertTrue(passwordEncoder.matches(temporary, stored(rita).getPassword()));
      } else {
        assertFalse(response.getContentAsString().contains("temporaryPassword"));
      }
    }
    assertEquals(1, stored(rita).getTokenVersion());
  }

  @Test
  void aResetOvertakenByThePasswordChangeIsRejectedAndKeepsTheUsersPassword() throws Exception {
    String admin = seedAdminAndGetBearerToken("admin.change@mysql.test");
    User rita = seedReceptionist();
    String session = "Bearer " + jwtService.generateToken(rita);
    // The user's change commits after the reset read the account and before it writes.
    doAnswer(
            invocation -> {
              assertEquals(204, CompletableFuture.supplyAsync(() -> change(session)).join());
              return invocation.callRealMethod();
            })
        .when(spiedPolicy)
        .generateSecureTemporaryPassword();

    MockHttpServletResponse response = reset(admin, rita.getId());

    assertEquals(409, response.getStatus());
    assertTrue(passwordEncoder.matches("Changed123!", stored(rita).getPassword()));
    assertFalse(stored(rita).isMustChangePassword());
  }

  private MockHttpServletResponse reset(String admin, Long id) {
    try {
      return mockMvc
          .perform(
              post("/receptionists/{id}/temporary-password", id).header("Authorization", admin))
          .andReturn()
          .getResponse();
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  private int change(String session) {
    try {
      return mockMvc
          .perform(
              post("/auth/change-password")
                  .header("Authorization", session)
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      "{\"currentPassword\":\"%s\",\"newPassword\":\"Changed123!\"}"
                          .formatted(OLD_PASSWORD)))
          .andReturn()
          .getResponse()
          .getStatus();
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  private User stored(User user) {
    return userRepository.findById(user.getId()).orElseThrow();
  }

  private User seedReceptionist() {
    User user = new User();
    user.setFirstName("Rita");
    user.setLastName("Sol");
    user.setEmail("rita.reset@mysql.test");
    user.setPassword(passwordEncoder.encode(OLD_PASSWORD));
    user.setRole(Role.RECEPTIONIST);
    return userRepository.save(user);
  }
}
