package com.dh.dentalClinicMVC.integration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.repository.IUserRepository;
import com.dh.dentalClinicMVC.service.impl.UserPasswordPolicy;
import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/** Public endpoint races against the disposable MySQL instance. */
class MySqlPatientPasswordResetTest extends AbstractMySqlIntegrationTest {
  private static final String OLD = "Original123!";
  private static final String CHANGED = "Changed123!";

  @MockitoSpyBean private IPatientRepository patients;
  @MockitoSpyBean private IUserRepository spiedUsers;
  @MockitoSpyBean private UserPasswordPolicy passwordPolicy;

  @Test
  void overlappingResetsHaveOneWinner() throws Exception {
    String admin = seedAdminAndGetBearerToken("admin.reset.patient@mysql.test");
    Patient patient = seed();
    CyclicBarrier barrier = new CyclicBarrier(2);
    doAnswer(
            invocation -> {
              barrier.await(10, TimeUnit.SECONDS);
              return invocation.callRealMethod();
            })
        .when(passwordPolicy)
        .generateSecureTemporaryPassword();
    List<MockHttpServletResponse> responses;
    try (ExecutorService executor = Executors.newFixedThreadPool(2)) {
      var first = CompletableFuture.supplyAsync(() -> reset(admin, patient.getId()), executor);
      var second = CompletableFuture.supplyAsync(() -> reset(admin, patient.getId()), executor);
      responses = List.of(first.get(20, TimeUnit.SECONDS), second.get(20, TimeUnit.SECONDS));
    }
    assertEquals(
        List.of(200, 409),
        responses.stream().map(MockHttpServletResponse::getStatus).sorted().toList());
    MockHttpServletResponse winner =
        responses.stream().filter(r -> r.getStatus() == 200).findFirst().orElseThrow();
    assertResetState(patient, winner);
    assertFalse(
        responses.stream()
            .filter(r -> r.getStatus() == 409)
            .findFirst()
            .orElseThrow()
            .getContentAsString()
            .contains("temporaryPassword"));
  }

  @Test
  void resetWinsAgainstStaleLogout() throws Exception {
    resetWinsAgainstMutation(false);
  }

  @Test
  void resetWinsAgainstStalePasswordChange() throws Exception {
    resetWinsAgainstMutation(true);
  }

  private void resetWinsAgainstMutation(boolean change) throws Exception {
    String admin = seedAdminAndGetBearerToken("admin.auth.patient@mysql.test");
    Patient patient = seed();
    String session = "Bearer " + jwtService.generateToken(patient);
    AtomicReference<MockHttpServletResponse> reset = new AtomicReference<>();
    doAnswer(
            invocation -> {
              Object user = spiedUsers.findById(patient.getId());
              boolean authService =
                  java.util.Arrays.stream(Thread.currentThread().getStackTrace())
                      .anyMatch(
                          frame ->
                              frame.getClassName().endsWith(".AuthenticationService")
                                  && (frame.getMethodName().equals("logout")
                                      || frame.getMethodName().equals("changePassword")));
              if (authService) {
                reset.set(
                    CompletableFuture.supplyAsync(() -> reset(admin, patient.getId()))
                        .get(10, TimeUnit.SECONDS));
              }
              return user;
            })
        .when(spiedUsers)
        .findByEmail(patient.getEmail());
    int status = change ? change(session) : logout(session);
    assertEquals(200, reset.get().getStatus());
    assertEquals(409, status);
    assertResetState(patient, reset.get());
    assertEquals(
        401,
        mockMvc
            .perform(get("/auth/me").header("Authorization", session))
            .andReturn()
            .getResponse()
            .getStatus());
  }

  @Test
  void changeAndLogoutOvertakeReset() throws Exception {
    overtakesReset(true);
  }

  @Test
  void logoutOvertakesReset() throws Exception {
    overtakesReset(false);
  }

  private void overtakesReset(boolean change) throws Exception {
    String admin = seedAdminAndGetBearerToken("admin.reverse.patient@mysql.test");
    Patient patient = seed();
    String session = "Bearer " + jwtService.generateToken(patient);
    doAnswer(
            invocation -> {
              int result =
                  CompletableFuture.supplyAsync(() -> change ? change(session) : logout(session))
                      .get(10, TimeUnit.SECONDS);
              assertEquals(204, result);
              return invocation.callRealMethod();
            })
        .when(passwordPolicy)
        .generateSecureTemporaryPassword();
    assertEquals(409, reset(admin, patient.getId()).getStatus());
    Patient saved = patients.findById(patient.getId()).orElseThrow();
    assertTrue(passwordEncoder.matches(change ? CHANGED : OLD, saved.getPassword()));
    assertFalse(saved.isMustChangePassword());
    assertEquals(1, saved.getTokenVersion());
  }

  @Test
  void stalePatientPutCannotUndoReset() throws Exception {
    String admin = seedAdminAndGetBearerToken("admin.self.put@mysql.test");
    Patient patient = seed();
    String session = "Bearer " + jwtService.generateToken(patient);
    AtomicReference<MockHttpServletResponse> reset = new AtomicReference<>();
    AtomicBoolean once = new AtomicBoolean();
    doAnswer(
            invocation -> {
              boolean fromOwnUpdate =
                  java.util.Arrays.stream(Thread.currentThread().getStackTrace())
                      .anyMatch(
                          frame ->
                              frame.getClassName().endsWith(".PatientServiceImpl")
                                  && frame.getMethodName().equals("updateOwn"));
              if (fromOwnUpdate && once.compareAndSet(false, true)) {
                reset.set(
                    CompletableFuture.supplyAsync(() -> reset(admin, patient.getId()))
                        .get(10, TimeUnit.SECONDS));
              }
              return lockVersion(invocation.getArgument(0));
            })
        .when(patients)
        .lockTokenVersion(anyLong());
    assertEquals(401, update(session, patient, null));
    assertEquals(200, reset.get().getStatus());
    assertResetState(patient, reset.get());
    assertEquals("Before", patients.findById(patient.getId()).orElseThrow().getFirstName());
  }

  @Test
  void adminProfilePutAfterResetCannotRestoreOldCredentials() throws Exception {
    String admin = seedAdminAndGetBearerToken("admin.profile.put@mysql.test");
    Patient patient = seed();
    AtomicReference<MockHttpServletResponse> reset = new AtomicReference<>();
    AtomicBoolean once = new AtomicBoolean();
    doAnswer(
            invocation -> {
              boolean fromUpdate =
                  java.util.Arrays.stream(Thread.currentThread().getStackTrace())
                      .anyMatch(
                          frame ->
                              frame.getClassName().endsWith(".PatientServiceImpl")
                                  && frame.getMethodName().equals("update"));
              if (fromUpdate && once.compareAndSet(false, true)) {
                reset.set(
                    CompletableFuture.supplyAsync(() -> reset(admin, patient.getId()))
                        .get(10, TimeUnit.SECONDS));
              }
              return lockVersion(invocation.getArgument(0));
            })
        .when(patients)
        .lockTokenVersion(anyLong());
    assertEquals(409, update(admin, patient, null));
    assertResetState(patient, reset.get());
    assertEquals("Before", patients.findById(patient.getId()).orElseThrow().getFirstName());
  }

  @Test
  void staleAdminPasswordPutCannotRestoreOldPassword() throws Exception {
    String admin = seedAdminAndGetBearerToken("admin.password.put@mysql.test");
    Patient patient = seed();
    AtomicReference<MockHttpServletResponse> reset = new AtomicReference<>();
    AtomicBoolean once = new AtomicBoolean();
    doAnswer(
            invocation -> {
              boolean fromUpdate =
                  java.util.Arrays.stream(Thread.currentThread().getStackTrace())
                      .anyMatch(
                          frame ->
                              frame.getClassName().endsWith(".PatientServiceImpl")
                                  && frame.getMethodName().equals("update"));
              if (fromUpdate && once.compareAndSet(false, true)) {
                reset.set(
                    CompletableFuture.supplyAsync(() -> reset(admin, patient.getId()))
                        .get(10, TimeUnit.SECONDS));
              }
              return lockVersion(invocation.getArgument(0));
            })
        .when(patients)
        .lockTokenVersion(anyLong());
    assertEquals(409, update(admin, patient, OLD));
    assertResetState(patient, reset.get());
  }

  @Test
  void passwordPutOvertakesResetButProfilePutDoesNotEraseReset() throws Exception {
    putOvertakesReset(true);
  }

  @Test
  void profilePutOvertakesReset() throws Exception {
    putOvertakesReset(false);
  }

  private void putOvertakesReset(boolean password) throws Exception {
    String admin = seedAdminAndGetBearerToken("admin.first.put@mysql.test");
    Patient patient = seed();
    doAnswer(
            invocation -> {
              assertEquals(
                  200,
                  CompletableFuture.supplyAsync(
                          () -> update(admin, patient, password ? CHANGED : null))
                      .get(10, TimeUnit.SECONDS));
              return invocation.callRealMethod();
            })
        .when(passwordPolicy)
        .generateSecureTemporaryPassword();
    MockHttpServletResponse result = reset(admin, patient.getId());
    assertEquals(password ? 409 : 200, result.getStatus());
    Patient saved = patients.findById(patient.getId()).orElseThrow();
    assertEquals("After", saved.getFirstName());
    if (password) {
      assertTrue(passwordEncoder.matches(CHANGED, saved.getPassword()));
      assertFalse(saved.isMustChangePassword());
    } else {
      assertResetState(patient, result);
    }
  }

  // Execute the repository's same locking read on the current transaction/connection.
  private java.util.Optional<Integer> lockVersion(Long id) {
    return jdbcTemplate
        .query(
            "SELECT token_version FROM users WHERE id = ? FOR UPDATE",
            (result, row) -> result.getInt(1),
            id)
        .stream()
        .findFirst();
  }

  private Patient seed() {
    Patient patient = new Patient();
    patient.setFirstName("Before");
    patient.setLastName("Patient");
    patient.setEmail("patient.reset@mysql.test");
    patient.setPassword(passwordEncoder.encode(OLD));
    patient.setRole(Role.PATIENT);
    patient.setCardIdentity(33111222);
    patient.setAdmissionDate(LocalDate.of(2025, 1, 1));
    return patients.saveAndFlush(patient);
  }

  private void assertResetState(Patient patient, MockHttpServletResponse response)
      throws Exception {
    String temporary =
        objectMapper.readTree(response.getContentAsString()).get("temporaryPassword").asString();
    Patient stored = patients.findById(patient.getId()).orElseThrow();
    assertTrue(passwordEncoder.matches(temporary, stored.getPassword()));
    assertFalse(passwordEncoder.matches(OLD, stored.getPassword()));
    assertTrue(stored.isMustChangePassword());
    assertEquals(1, stored.getTokenVersion());
    assertEquals(
        401,
        mockMvc
            .perform(
                post("/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        "{\"email\":\"%s\",\"password\":\"%s\"}"
                            .formatted(patient.getEmail(), OLD)))
            .andReturn()
            .getResponse()
            .getStatus());
    assertEquals(
        401,
        mockMvc
            .perform(
                get("/auth/me")
                    .header("Authorization", "Bearer " + jwtService.generateToken(patient)))
            .andReturn()
            .getResponse()
            .getStatus());
    MockHttpServletResponse login =
        mockMvc
            .perform(
                post("/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        "{\"email\":\"%s\",\"password\":\"%s\"}"
                            .formatted(patient.getEmail(), temporary)))
            .andReturn()
            .getResponse();
    assertEquals(200, login.getStatus());
    assertTrue(
        objectMapper.readTree(login.getContentAsString()).get("mustChangePassword").asBoolean());
  }

  private MockHttpServletResponse reset(String admin, Long id) {
    try {
      return mockMvc
          .perform(post("/patients/{id}/temporary-password", id).header("Authorization", admin))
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
                      "{\"currentPassword\":\"%s\",\"newPassword\":\"%s\"}"
                          .formatted(OLD, CHANGED)))
          .andReturn()
          .getResponse()
          .getStatus();
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  private int logout(String session) {
    try {
      return mockMvc
          .perform(post("/auth/logout").header("Authorization", session))
          .andReturn()
          .getResponse()
          .getStatus();
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  private int update(String session, Patient patient, String password) {
    try {
      String extra = password == null ? "" : ",\"password\":\"" + password + "\"";
      String body =
          "{\"firstName\":\"After\",\"lastName\":\"Patient\",\"email\":\"%s\","
              + "\"cardIdentity\":33111222,\"admissionDate\":\"2025-01-01\"%s}";
      return mockMvc
          .perform(
              put("/patients/{id}", patient.getId())
                  .header("Authorization", session)
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(body.formatted(patient.getEmail(), extra)))
          .andReturn()
          .getResponse()
          .getStatus();
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }
}
