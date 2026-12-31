package com.dh.dentalClinicMVC.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.support.AppUserAuthentication;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.annotation.Rollback;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

// Item 2a/2b: PatientController.update() IDOR + privilege escalation, and
// findById() self-scoping. Covers the allow/deny matrix from
// specs/object-level-authorization/spec.md.
//
// Update target now comes from the path (`PUT /patients/{id}`), not the
// body: PatientRequestDTO structurally excludes `id`/`role`, so there is
// nothing left to strip. Non-admin path-id vs own-id mismatch is now a
// 403 (hardened from the previous "silently redirect to own record"
// behavior) — see design.md Decision 3.
//
// Uses the full security filter chain (not addFilters=false) because the
// controller methods under test take an `Authentication` parameter resolved
// by Spring MVC's argument resolver, which reads HttpServletRequest's
// principal — only populated when the security filter chain actually runs.
// A bare test-user annotation alone (with addFilters=false) only seeds
// SecurityContextHolder for @PreAuthorize's AOP interceptor, not the
// servlet-level principal, and would NPE on the `Authentication` parameter.
// Same pattern already used in AppointmentControllerTest for this reason.
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@Rollback
class PatientControllerAuthzTest {

  @Autowired private MockMvc mockMvc;

  @Autowired private ObjectMapper objectMapper;

  @Autowired private IPatientRepository patientRepository;

  private Patient seedPatient(String email, int cardIdentity, String firstName, String lastName) {
    Patient patient = new Patient();
    patient.setEmail(email);
    patient.setFirstName(firstName);
    patient.setLastName(lastName);
    patient.setPassword("irrelevant-hash");
    patient.setRole(Role.PATIENT);
    patient.setCardIdentity(cardIdentity);
    patient.setAdmissionDate(LocalDate.now());
    return patientRepository.save(patient);
  }

  private RequestPostProcessor authAs(String email, String role) {
    SecurityContext context = SecurityContextHolder.createEmptyContext();
    Patient patient =
        "PATIENT".equals(role) ? patientRepository.findByEmail(email).orElse(null) : null;
    context.setAuthentication(
        patient == null
            ? AppUserAuthentication.of(email, Role.valueOf(role))
            : UsernamePasswordAuthenticationToken.authenticated(
                patient, null, patient.getAuthorities()));
    return SecurityMockMvcRequestPostProcessors.securityContext(context);
  }

  // Full editable-field-set body matching PatientRequestDTO (D1: full-replace PUT).
  private static Map<String, Object> fullUpdateBody(
      String firstName, String lastName, String email, int cardIdentity) {
    Map<String, Object> body = new HashMap<>();
    body.put("firstName", firstName);
    body.put("lastName", lastName);
    body.put("email", email);
    body.put("cardIdentity", cardIdentity);
    body.put("phone", "11 1234-5678");
    body.put("admissionDate", LocalDate.now().toString());
    return body;
  }

  // --- update() ---

  @Test
  public void whenPatientUpdatesOwnRecordWithFullPayload_thenSucceeds() throws Exception {
    Patient own = seedPatient("self-update@test.com", 70001, "Original", "Name");

    Map<String, Object> body = fullUpdateBody("Updated", "Name", "self-update@test.com", 70001);

    mockMvc
        .perform(
            put("/patients/{id}", own.getId())
                .with(csrf())
                .with(authAs("self-update@test.com", "PATIENT"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)))
        .andExpect(status().isOk());

    Patient reloaded = patientRepository.findById(own.getId()).orElseThrow();
    assertEquals("Updated", reloaded.getFirstName());
  }

  @Test
  public void whenPatientUpdatesOwnRecordWithDifferentEmail_thenEmailIsPreservedNotOverwritten()
      throws Exception {
    Patient own = seedPatient("original-email@test.com", 70012, "Original", "Name");

    Map<String, Object> body =
        fullUpdateBody("Updated", "Name", "attempted-new-email@test.com", 70012);

    mockMvc
        .perform(
            put("/patients/{id}", own.getId())
                .with(csrf())
                .with(authAs("original-email@test.com", "PATIENT"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)))
        .andExpect(status().isOk());

    Patient reloaded = patientRepository.findById(own.getId()).orElseThrow();
    assertEquals("Updated", reloaded.getFirstName(), "Other fields must still update");
    assertEquals(
        "original-email@test.com",
        reloaded.getEmail(),
        "Self-update must not change email even when a different one is submitted");
  }

  @Test
  public void
      whenPatientUpdatesOwnRecordWithDifferentCardIdentity_thenCardIdentityIsPreservedNotOverwritten()
          throws Exception {
    Patient another = seedPatient("cardidentity-taken@test.com", 70013, "Taken", "Slot");
    Patient own = seedPatient("cardidentity-owner@test.com", 70014, "Original", "Name");

    // Submits another patient's cardIdentity: if applied as-is this would hit the unique
    // constraint; it must instead be silently ignored (preserved), like email already is.
    Map<String, Object> body =
        fullUpdateBody("Updated", "Name", "cardidentity-owner@test.com", another.getCardIdentity());

    mockMvc
        .perform(
            put("/patients/{id}", own.getId())
                .with(csrf())
                .with(authAs("cardidentity-owner@test.com", "PATIENT"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)))
        .andExpect(status().isOk());

    Patient reloaded = patientRepository.findById(own.getId()).orElseThrow();
    assertEquals("Updated", reloaded.getFirstName(), "Other fields must still update");
    assertEquals(
        70014,
        reloaded.getCardIdentity(),
        "Self-update must not change cardIdentity even when another patient's is submitted");
  }

  @Test
  public void
      whenPatientUpdatesOwnRecordWithDifferentAdmissionDate_thenAdmissionDateIsPreservedNotOverwritten()
          throws Exception {
    Patient own = seedPatient("admission-owner@test.com", 70020, "Original", "Name");
    LocalDate originalAdmissionDate = LocalDate.of(2025, 6, 15);
    own.setAdmissionDate(originalAdmissionDate);
    patientRepository.save(own);

    Map<String, Object> body = fullUpdateBody("Updated", "Name", "admission-owner@test.com", 70020);
    body.put("admissionDate", "2020-01-01");

    mockMvc
        .perform(
            put("/patients/{id}", own.getId())
                .with(csrf())
                .with(authAs("admission-owner@test.com", "PATIENT"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)))
        .andExpect(status().isOk());

    Patient reloaded = patientRepository.findById(own.getId()).orElseThrow();
    assertEquals("Updated", reloaded.getFirstName(), "Other fields must still update");
    assertEquals(
        originalAdmissionDate,
        reloaded.getAdmissionDate(),
        "Self-update must not change admissionDate even when a different date is submitted");
  }

  @Test
  public void whenAdminUpdatesPatientAdmissionDate_thenAdmissionDateIsUpdated() throws Exception {
    Patient target = seedPatient("admin-admission-target@test.com", 70021, "Before", "Admin");
    LocalDate newAdmissionDate = LocalDate.of(2025, 1, 10);

    Map<String, Object> body =
        fullUpdateBody("After", "Admin", "admin-admission-target@test.com", 70021);
    body.put("admissionDate", newAdmissionDate.toString());

    mockMvc
        .perform(
            put("/patients/{id}", target.getId())
                .with(csrf())
                .with(authAs("admin@test.com", "ADMIN"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)))
        .andExpect(status().isOk());

    Patient reloaded = patientRepository.findById(target.getId()).orElseThrow();
    assertEquals(newAdmissionDate, reloaded.getAdmissionDate());
  }

  @Test
  public void whenPatientRequestsUpdateOfDifferentPathId_thenForbiddenAndVictimUnchanged()
      throws Exception {
    seedPatient("attacker@test.com", 70002, "Attacker", "Self");
    Patient victim = seedPatient("victim@test.com", 70003, "Victim", "Original");

    Map<String, Object> body =
        fullUpdateBody("Hijacked", "Hijacked", "victim-hijacked@test.com", 70003);

    mockMvc
        .perform(
            put("/patients/{id}", victim.getId())
                .with(csrf())
                .with(authAs("attacker@test.com", "PATIENT"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.error").value("Acceso denegado"))
        .andExpect(jsonPath("$.status").value(403))
        .andExpect(jsonPath("$.message").value("No tienes permisos para realizar esta acción"));

    Patient reloadedVictim = patientRepository.findById(victim.getId()).orElseThrow();
    assertEquals("Victim", reloadedVictim.getFirstName(), "Victim firstName must be untouched");
    assertEquals("Original", reloadedVictim.getLastName(), "Victim lastName must be untouched");
    assertEquals("victim@test.com", reloadedVictim.getEmail(), "Victim email must be untouched");
    assertEquals(Role.PATIENT, reloadedVictim.getRole(), "Victim role must be untouched");
  }

  @Test
  public void whenPatientSendsInjectedIdAndRoleInBody_thenIgnored() throws Exception {
    Patient own = seedPatient("wannabe-admin@test.com", 70004, "Wanna", "Be");
    Patient other = seedPatient("other-row@test.com", 70011, "Other", "Row");

    Map<String, Object> body = fullUpdateBody("Wanna", "Be", "wannabe-admin@test.com", 70004);
    body.put("id", other.getId()); // structurally ignored: PatientRequestDTO has no id field
    body.put("role", "ADMIN"); // structurally ignored: PatientRequestDTO has no role field

    mockMvc
        .perform(
            put("/patients/{id}", own.getId())
                .with(csrf())
                .with(authAs("wannabe-admin@test.com", "PATIENT"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)))
        .andExpect(status().isOk());

    Patient reloadedOwn = patientRepository.findById(own.getId()).orElseThrow();
    assertTrue(
        reloadedOwn.getRole() != Role.ADMIN,
        "Caller role must never become ADMIN, was " + reloadedOwn.getRole());

    Patient reloadedOther = patientRepository.findById(other.getId()).orElseThrow();
    assertEquals(
        "Other",
        reloadedOther.getFirstName(),
        "Injected body id must not redirect the update to another row");
  }

  // R3 (authz-cleanup-round-2, Phase 5.5): PATIENT principal with no backing
  // Patient row (stale principal) must get 401, not 403 — see
  // specs/stale-principal-resolution/spec.md.
  @Test
  public void whenPatientHasNoBackingRecordOnUpdate_then401Unauthorized() throws Exception {
    Patient victim = seedPatient("stale-update-victim@test.com", 70015, "Victim", "Untouched");

    Map<String, Object> body =
        fullUpdateBody("Hijacked", "Hijacked", "stale-update-victim@test.com", 70015);

    mockMvc
        .perform(
            put("/patients/{id}", victim.getId())
                .with(csrf())
                .with(authAs("ghost-patient@test.com", "PATIENT"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.status").value(401));

    Patient reloadedVictim = patientRepository.findById(victim.getId()).orElseThrow();
    assertEquals("Victim", reloadedVictim.getFirstName(), "Victim firstName must be untouched");
  }

  // T5 (S1): self-PUT with a non-blank password is now an explicit 400 that persists nothing;
  // password rotation goes through /auth/change-password.
  @Test
  public void whenPatientUpdatesOwnRecordWithPassword_then400AndNothingIsPersisted()
      throws Exception {
    Patient own = seedPatient("self-pw-patient@test.com", 70017, "Original", "Name");
    String originalHash = own.getPassword();

    Map<String, Object> body = fullUpdateBody("Updated", "Name", "self-pw-patient@test.com", 70017);
    body.put("password", "NewPass123!");

    mockMvc
        .perform(
            put("/patients/{id}", own.getId())
                .with(csrf())
                .with(authAs("self-pw-patient@test.com", "PATIENT"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.status").value(400))
        .andExpect(
            jsonPath("$.message").value("Password changes must go through /auth/change-password"));

    Patient reloaded = patientRepository.findById(own.getId()).orElseThrow();
    assertEquals(
        "Original", reloaded.getFirstName(), "Rejected self-update must not persist any field");
    assertEquals(
        originalHash,
        reloaded.getPassword(),
        "Rejected self-update must not change password; rotation goes through"
            + " /auth/change-password");
  }

  @Test
  public void whenAdminUpdatesPatientWithShortPassword_thenBadRequestAndPasswordUnchanged()
      throws Exception {
    Patient target = seedPatient("admin-short-pw@test.com", 70018, "Before", "Admin");
    String originalHash = target.getPassword();

    Map<String, Object> body = fullUpdateBody("After", "Admin", "admin-short-pw@test.com", 70018);
    body.put("password", "12345");

    mockMvc
        .perform(
            put("/patients/{id}", target.getId())
                .with(csrf())
                .with(authAs("admin@test.com", "ADMIN"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.status").value(400))
        .andExpect(jsonPath("$.message").value("La contraseña debe tener al menos 6 caracteres"));

    Patient reloaded = patientRepository.findById(target.getId()).orElseThrow();
    assertEquals(originalHash, reloaded.getPassword());
  }

  @Test
  public void whenAdminUpdatesPatientWithValidPassword_thenPasswordIsEncodedAndUpdated()
      throws Exception {
    Patient target = seedPatient("admin-valid-pw@test.com", 70019, "Before", "Admin");
    String originalHash = target.getPassword();

    Map<String, Object> body = fullUpdateBody("After", "Admin", "admin-valid-pw@test.com", 70019);
    body.put("password", "ValidPass123!");

    mockMvc
        .perform(
            put("/patients/{id}", target.getId())
                .with(csrf())
                .with(authAs("admin@test.com", "ADMIN"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)))
        .andExpect(status().isOk());

    Patient reloaded = patientRepository.findById(target.getId()).orElseThrow();
    assertTrue(
        !originalHash.equals(reloaded.getPassword()) && reloaded.getPassword().startsWith("$2"),
        "ADMIN update with valid password must encode and persist the new password");
  }

  @Test
  public void whenAdminUpdatesAnyPatientByPathId_thenSucceeds() throws Exception {
    Patient target = seedPatient("admin-target@test.com", 70005, "Before", "Admin");

    Map<String, Object> body = fullUpdateBody("After", "Admin", "admin-target@test.com", 70005);

    mockMvc
        .perform(
            put("/patients/{id}", target.getId())
                .with(csrf())
                .with(authAs("admin@test.com", "ADMIN"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)))
        .andExpect(status().isOk());

    Patient reloaded = patientRepository.findById(target.getId()).orElseThrow();
    assertEquals("After", reloaded.getFirstName());
  }

  // --- findById() --- (unchanged behavior; preserved as regression coverage)

  @Test
  public void whenPatientRequestsOwnId_thenOkWithOwnData() throws Exception {
    Patient own = seedPatient("find-self@test.com", 70006, "Find", "Self");

    mockMvc
        .perform(
            get("/patients/" + own.getId())
                .with(authAs("find-self@test.com", "PATIENT"))
                .accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.firstName").value("Find"));
  }

  @Test
  public void whenPatientRequestsDifferentId_thenForbiddenNoDataLeaked() throws Exception {
    seedPatient("find-self-requester@test.com", 70007, "Requester", "Self");
    Patient other = seedPatient("find-other-victim@test.com", 70008, "Other", "Victim");

    mockMvc
        .perform(
            get("/patients/" + other.getId())
                .with(authAs("find-self-requester@test.com", "PATIENT"))
                .accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.firstName").doesNotExist())
        .andExpect(jsonPath("$.error").value("Acceso denegado"))
        .andExpect(jsonPath("$.status").value(403))
        .andExpect(jsonPath("$.message").value("No tienes permisos para realizar esta acción"));
  }

  @Test
  public void whenAdminRequestsAnyPatientId_thenOk() throws Exception {
    Patient target = seedPatient("admin-find-target@test.com", 70009, "Admin", "Visible");

    mockMvc
        .perform(
            get("/patients/" + target.getId())
                .with(authAs("admin-find@test.com", "ADMIN"))
                .accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.firstName").value("Admin"));
  }

  // R3 (authz-cleanup-round-2, Phase 5.6): PATIENT principal with no backing
  // Patient row (stale principal) must get 401, not 403.
  @Test
  public void whenPatientHasNoBackingRecordOnFindById_then401Unauthorized() throws Exception {
    Patient target = seedPatient("stale-findbyid-target@test.com", 70016, "Target", "Data");

    mockMvc
        .perform(
            get("/patients/" + target.getId())
                .with(authAs("ghost-patient-find@test.com", "PATIENT"))
                .accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.status").value(401))
        .andExpect(jsonPath("$.firstName").doesNotExist());
  }

  // S1: 404 for a missing patient must carry the ErrorResponse body
  // (previously an empty body from the controller's null check).
  @Test
  public void whenAdminRequestsNonExistentPatient_then404WithErrorBody() throws Exception {
    mockMvc
        .perform(
            get("/patients/999999")
                .with(authAs("admin-404-patient@test.com", "ADMIN"))
                .accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.error").value("Recurso no encontrado"))
        .andExpect(jsonPath("$.status").value(404))
        .andExpect(jsonPath("$.message").value("Paciente no encontrado con ID: 999999"));
  }

  @Test
  public void whenDentistRequestsAnyPatientId_thenOk() throws Exception {
    Patient target = seedPatient("dentist-find-target@test.com", 70010, "Dentist", "Visible");

    mockMvc
        .perform(
            get("/patients/" + target.getId())
                .with(authAs("dentist-find@test.com", "DENTIST"))
                .accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.firstName").value("Dentist"));
  }

  // --- check-email & check-card-identity (ADMIN only) ---

  @Test
  public void whenNonAdminChecksEmailOrCardIdentity_thenForbidden() throws Exception {
    mockMvc
        .perform(
            get("/patients/check-email")
                .param("email", "nobody@test.com")
                .with(authAs("patient-check@test.com", "PATIENT")))
        .andExpect(status().isForbidden());

    mockMvc
        .perform(
            get("/patients/check-email")
                .param("email", "nobody@test.com")
                .with(authAs("dentist-check@test.com", "DENTIST")))
        .andExpect(status().isForbidden());

    mockMvc
        .perform(
            get("/patients/check-card-identity")
                .param("cardIdentity", "12345678")
                .with(authAs("patient-check@test.com", "PATIENT")))
        .andExpect(status().isForbidden());

    mockMvc
        .perform(
            get("/patients/check-card-identity")
                .param("cardIdentity", "12345678")
                .with(authAs("dentist-check@test.com", "DENTIST")))
        .andExpect(status().isForbidden());
  }

  @Test
  public void whenAdminChecksEmailAndCardIdentity_thenOk() throws Exception {
    seedPatient("admin-check-patient@test.com", 70099, "Check", "Patient");

    mockMvc
        .perform(
            get("/patients/check-email")
                .param("email", "admin-check-patient@test.com")
                .with(authAs("admin-check@test.com", "ADMIN")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$").value(true));

    mockMvc
        .perform(
            get("/patients/check-card-identity")
                .param("cardIdentity", "70099")
                .with(authAs("admin-check@test.com", "ADMIN")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$").value(true));
  }
}
