package com.dh.dentalClinicMVC.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.dto.PatientRequestDTO;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.support.AppUserAuthentication;
import com.jayway.jsonpath.JsonPath;
import jakarta.persistence.EntityManager;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.annotation.Rollback;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/** Patient phone contract: required on every new registration, preserved on update (D1, D2). */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = "app.rate-limit.auth.enabled=false")
@Transactional
@Rollback
class PatientPhoneTest {

  private static final String ERROR = "Ingresá un teléfono válido, con código de área";
  private static final String EMAIL = "phone-patient@test.com";

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private JdbcTemplate jdbc;
  @Autowired private EntityManager entityManager;
  @Autowired private IPatientRepository patients;

  private RequestPostProcessor authAs(String email, Role role) {
    SecurityContext context = SecurityContextHolder.createEmptyContext();
    var patient = role == Role.PATIENT ? patients.findByEmail(email).orElse(null) : null;
    context.setAuthentication(
        patient == null
            ? AppUserAuthentication.of(email, role)
            : UsernamePasswordAuthenticationToken.authenticated(
                patient, null, patient.getAuthorities()));
    return SecurityMockMvcRequestPostProcessors.securityContext(context);
  }

  private RequestPostProcessor admin() {
    return authAs("admin@test.com", Role.ADMIN);
  }

  private static Map<String, Object> patientBody(String phone) {
    Map<String, Object> body = new HashMap<>();
    body.put("firstName", "Phone");
    body.put("lastName", "Patient");
    body.put("email", EMAIL);
    body.put("cardIdentity", 93000001);
    body.put("admissionDate", LocalDate.now().toString());
    if (phone != null) {
      body.put("phone", phone);
    }
    return body;
  }

  private static Map<String, Object> registerBody(String phone) {
    Map<String, Object> body = patientBody(phone);
    body.remove("admissionDate");
    body.put("password", "Secret123!");
    return body;
  }

  private MockHttpServletRequestBuilder json(
      MockHttpServletRequestBuilder request, Map<String, Object> body) throws Exception {
    return request
        .with(csrf())
        .contentType(MediaType.APPLICATION_JSON)
        .content(objectMapper.writeValueAsString(body));
  }

  private long createPatient(String phone) throws Exception {
    Map<String, Object> body = patientBody(phone);
    // The self-update examples exercise an active account, not a first-login session.
    body.put("password", "ActiveTest123!");
    String response =
        mockMvc
            .perform(json(post("/patients"), body).with(admin()))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return ((Number) JsonPath.read(response, "$.id")).longValue();
  }

  private String storedPhone(long id) {
    // JDBC bypasses the persistence context: write pending changes before reading the column.
    entityManager.flush();
    return jdbc.queryForObject("SELECT phone FROM patients WHERE id = ?", String.class, id);
  }

  private long usersWithEmail() {
    List<Long> ids = jdbc.queryForList("SELECT id FROM users WHERE email = ?", Long.class, EMAIL);
    return ids.size();
  }

  @ParameterizedTest
  @NullSource
  @ValueSource(
      strings = {
        "",
        "   ",
        "11 1234-ABCD",
        "11.1234.5678",
        "1234567",
        "1234567890123456",
        "1 - - - - - - - - - - - - - - - 2345678"
      })
  void createAndRegisterRejectAnUnusablePhoneAndStoreNothing(String phone) throws Exception {
    mockMvc
        .perform(json(post("/patients"), patientBody(phone)).with(admin()))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.error").value("Datos inválidos"))
        .andExpect(jsonPath("$.fieldErrors.phone").value(ERROR));
    mockMvc
        .perform(json(post("/auth/register"), registerBody(phone)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.error").value("Datos inválidos"))
        .andExpect(jsonPath("$.fieldErrors.phone").value(ERROR));

    assertThat(usersWithEmail()).isZero();
  }

  @ParameterizedTest
  @ValueSource(strings = {"12345678", "123456789012345", "+54 (11) 1234-5678"})
  void createStoresAnAcceptedPhoneAsTyped(String phone) throws Exception {
    long id = createPatient("  " + phone + "  ");

    assertThat(storedPhone(id)).isEqualTo(phone);
    mockMvc
        .perform(get("/patients/" + id).with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.phone").value(phone));
  }

  @ParameterizedTest
  @ValueSource(strings = {"12345678", "123456789012345"})
  void registerStoresAnAcceptedPhone(String phone) throws Exception {
    String response =
        mockMvc
            .perform(json(post("/auth/register"), registerBody(phone)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertThat(storedPhone(((Number) JsonPath.read(response, "$.id")).longValue()))
        .isEqualTo(phone);
  }

  @Test
  void registerStoresAPaddedPhoneWithoutTheSurroundingSpaces() throws Exception {
    String response =
        mockMvc
            .perform(json(post("/auth/register"), registerBody("  +54 (11) 1234-5678  ")))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertThat(storedPhone(((Number) JsonPath.read(response, "$.id")).longValue()))
        .isEqualTo("+54 (11) 1234-5678");
  }

  @ParameterizedTest
  @NullSource
  @ValueSource(strings = {"", "   "})
  void updateWithoutPhoneKeepsTheStoredOne(String phone) throws Exception {
    long id = createPatient("11 1234-5678");

    mockMvc
        .perform(json(put("/patients/" + id), patientBody(phone)).with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.phone").value("11 1234-5678"));

    assertThat(storedPhone(id)).isEqualTo("11 1234-5678");
  }

  @Test
  void aPatientWithoutPhoneCanStillBeUpdated() throws Exception {
    long id = createPatient("11 1234-5678");
    entityManager.flush();
    jdbc.update("UPDATE patients SET phone = NULL WHERE id = ?", id);
    entityManager.clear();
    Map<String, Object> body = patientBody(null);
    body.put("firstName", "Renamed");

    mockMvc
        .perform(json(put("/patients/" + id), body).with(admin()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.firstName").value("Renamed"))
        .andExpect(jsonPath("$.phone").doesNotExist());

    assertThat(storedPhone(id)).isNull();
  }

  @Test
  void adminAndThePatientCanSetThePhone() throws Exception {
    long id = createPatient("11 1234-5678");

    mockMvc
        .perform(json(put("/patients/" + id), patientBody("11 2222-3333")).with(admin()))
        .andExpect(status().isOk());
    assertThat(storedPhone(id)).isEqualTo("11 2222-3333");

    mockMvc
        .perform(
            json(put("/patients/" + id), patientBody("11 4444-5555"))
                .with(authAs(EMAIL, Role.PATIENT)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.phone").value("11 4444-5555"));
    assertThat(storedPhone(id)).isEqualTo("11 4444-5555");
  }

  @Test
  void onlyAdminAndThePatientReadThePhone() throws Exception {
    long id = createPatient("11 1234-5678");
    RequestPostProcessor dentist = authAs("phone-dentist@test.com", Role.DENTIST);
    String inList = "$[?(@.id == " + id + ")]";

    mockMvc
        .perform(get("/patients/" + id).with(dentist))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.email").value(EMAIL))
        .andExpect(jsonPath("$.phone").doesNotExist());
    mockMvc
        .perform(get("/patients").with(dentist))
        .andExpect(status().isOk())
        .andExpect(jsonPath(inList + ".email").value(EMAIL))
        .andExpect(jsonPath("$[*].phone").isEmpty());

    mockMvc
        .perform(get("/patients").with(admin()))
        .andExpect(jsonPath(inList + ".phone").value("11 1234-5678"));
    mockMvc
        .perform(get("/patients/" + id).with(admin()))
        .andExpect(jsonPath("$.phone").value("11 1234-5678"));
    mockMvc
        .perform(get("/patients/" + id).with(authAs(EMAIL, Role.PATIENT)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.phone").value("11 1234-5678"));
  }

  @Test
  void updateRejectsAMalformedPhoneAndKeepsTheStoredOne() throws Exception {
    long id = createPatient("11 1234-5678");

    mockMvc
        .perform(json(put("/patients/" + id), patientBody("1234567")).with(admin()))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fieldErrors.phone").value(ERROR));

    assertThat(storedPhone(id)).isEqualTo("11 1234-5678");
  }

  @Test
  void requestToStringDoesNotExposeThePhone() throws Exception {
    PatientRequestDTO request =
        objectMapper.readValue(
            objectMapper.writeValueAsString(patientBody("11 9876-5432")), PatientRequestDTO.class);

    assertThat(request.toString()).doesNotContain("9876");
  }
}
