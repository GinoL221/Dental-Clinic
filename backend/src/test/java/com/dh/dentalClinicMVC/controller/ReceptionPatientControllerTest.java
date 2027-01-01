package com.dh.dentalClinicMVC.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.dto.ReceptionPatientIdentificationRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientRegistrationRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientRegistrationResponseDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientSearchRequestDTO;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.repository.IUserRepository;
import com.dh.dentalClinicMVC.support.AppUserAuthentication;
import com.jayway.jsonpath.JsonPath;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/** Reception search, identification and registration of patients (REC-08 to REC-13). */
// Its accounts have no id and share one bucket; the limit has its own test.
@SpringBootTest(
    properties = {
      "app.rate-limit.auth.enabled=false",
      "app.rate-limit.reception-patients.enabled=false"
    })
@AutoConfigureMockMvc
@Transactional
@ExtendWith(OutputCaptureExtension.class)
class ReceptionPatientControllerTest {

  private static final String BASE = "/reception/patients";
  private static final String SEARCH = BASE + "/search";
  private static final String IDENTIFY = BASE + "/identify";
  private static final String CONFLICT =
      "No se puede completar el alta con estos datos. Derivá a administración";
  private static final LocalDate TODAY = LocalDate.of(2031, 3, 4);

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private IPatientRepository patientRepository;
  @Autowired private IUserRepository userRepository;
  @Autowired private PasswordEncoder passwordEncoder;
  @MockitoBean private ClinicClock clinicClock;

  @BeforeEach
  void fixedClinicClock() {
    when(clinicClock.now()).thenReturn(LocalDateTime.of(2031, 3, 4, 23, 30));
  }

  // --- search (REC-08, REC-11) ---

  @Test
  void searchByDniReturnsOnlyTheMinimumFields() throws Exception {
    Patient ana = patient("Ana", "Paz", 30111222, "ana@rec.test", "11 1234-5678");
    patient("Ana", "Paz", 30111223, "otra@rec.test", "11 1234-5678");

    send(SEARCH, Map.of("cardIdentity", 30111222))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "no-store"))
        .andExpect(jsonPath("$.hasMore").value(false))
        .andExpect(jsonPath("$.results.length()").value(1))
        .andExpect(jsonPath("$.results[0].id").value(ana.getId()))
        .andExpect(jsonPath("$.results[0].firstName").value("Ana"))
        .andExpect(jsonPath("$.results[0].lastName").value("Paz"))
        .andExpect(jsonPath("$.results[0].maskedCardIdentity").value("****1222"))
        .andExpect(jsonPath("$.results[0].phoneMissing").value(false))
        .andExpect(jsonPath("$.results[0].length()").value(5));
  }

  @ParameterizedTest
  @CsvSource({"12345678,****5678", "12345,*2345", "1234,****", "7,*"})
  void maskingNeverRevealsAShortDniInFull(int dni, String masked) throws Exception {
    patient("Short", "Dni", dni, "short@rec.test", null);

    send(SEARCH, Map.of("cardIdentity", dni))
        .andExpect(jsonPath("$.results[0].maskedCardIdentity").value(masked))
        .andExpect(jsonPath("$.results[0].phoneMissing").value(true));
  }

  @Test
  void searchByNameMatchesPrefixesIgnoringCaseAndExtraSpacesInAStableOrder() throws Exception {
    patient("Juana", "Perez", 31000003, "c@rec.test", null);
    patient("Juan", "Perez", 31000001, "a@rec.test", null);
    patient("Juan", "Perez", 31000002, "b@rec.test", null);
    patient("Juan", "Alvarez Perez", 31000004, "d@rec.test", null);

    send(SEARCH, Map.of("firstName", "  jUA ", "lastName", " PER "))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.results.length()").value(3))
        .andExpect(jsonPath("$.results[0].maskedCardIdentity").value("****0001"))
        .andExpect(jsonPath("$.results[1].maskedCardIdentity").value("****0002"))
        .andExpect(jsonPath("$.results[2].maskedCardIdentity").value("****0003"));
  }

  @ParameterizedTest
  @CsvSource({"%%,Paz", "__,Paz", "An,%%", "!%,Paz"})
  void likeWildcardsAreLiteralText(String firstName, String lastName) throws Exception {
    patient("Ana", "Paz", 30111222, "ana@rec.test", null);

    send(SEARCH, Map.of("firstName", firstName, "lastName", lastName))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.results.length()").value(0));
  }

  @ParameterizedTest
  @CsvSource({"10,false", "11,true"})
  void searchReturnsAtMostTenAndFlagsThatThereAreMore(int count, boolean hasMore) throws Exception {
    for (int i = 0; i < count; i++) {
      patient("Lote", "Grande", 32000000 + i, "lote" + i + "@rec.test", null);
    }

    send(SEARCH, Map.of("firstName", "Lote", "lastName", "Grande"))
        .andExpect(jsonPath("$.results.length()").value(10))
        .andExpect(jsonPath("$.hasMore").value(hasMore));
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "{}",
        "{\"firstName\":\"Ana\"}",
        "{\"lastName\":\"Paz\"}",
        "{\"firstName\":\"A\",\"lastName\":\"Paz\"}",
        "{\"firstName\":\"Ana\",\"lastName\":\"  P \"}",
        "{\"firstName\":\"   \",\"lastName\":\"   \"}",
        "{\"cardIdentity\":30111222,\"firstName\":\"Ana\",\"lastName\":\"Paz\"}",
        "{\"cardIdentity\":30111222,\"lastName\":\"Paz\"}",
        "{\"cardIdentity\":0}",
        "{\"cardIdentity\":-5}"
      })
  void searchRejectsAnIncompleteOrMixedRequest(String body) throws Exception {
    mockMvc
        .perform(
            post(SEARCH).with(reception()).contentType(MediaType.APPLICATION_JSON).content(body))
        .andExpect(status().isBadRequest());
  }

  // --- identification (REC-09) ---

  @ParameterizedTest
  @CsvSource({
    "María José,Gómez Núñez,ana@rec.test",
    "'  maria   jose ','GOMEZ   nunez',ANA@REC.TEST",
    "Maria,Gómez Núñez,' ana@rec.test '"
  })
  void identifyAcceptsAccentsCaseExtraSpacesAndAnOmittedMiddleName(
      String firstName, String lastName, String email) throws Exception {
    Patient ana = patient("María José", "Gómez Núñez", 30111222, "ana@rec.test", "11 1234-5678");

    send(IDENTIFY, identity(firstName, lastName, 30111222, email))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "no-store"))
        .andExpect(jsonPath("$.id").value(ana.getId()))
        .andExpect(jsonPath("$.firstName").value("María José"))
        .andExpect(jsonPath("$.lastName").value("Gómez Núñez"))
        .andExpect(jsonPath("$.maskedCardIdentity").value("****1222"))
        .andExpect(jsonPath("$.phone").value("11 1234-5678"))
        .andExpect(jsonPath("$.length()").value(5));
  }

  @Test
  void everyMismatchGetsTheSameAnswerAndNothingPersonalIsLogged(CapturedOutput output)
      throws Exception {
    patient("Mariana Luz", "Quiroga", 30111222, "quiroga@rec.test", "11 8765-4321");
    patient("Otra", "Persona", 30999888, "otra@rec.test", null);
    List<Map<String, Object>> mismatches =
        List.of(
            identity("Mariana", "Quiroga", 39999999, "quiroga@rec.test"),
            identity("Mariana", "Quiroga", 30111222, "otra@rec.test"),
            identity("Mariana", "Quiroga", 30111222, "no-es-un-correo"),
            identity("Marina", "Quiroga", 30111222, "quiroga@rec.test"),
            identity("Mari", "Quiroga", 30111222, "quiroga@rec.test"),
            identity("Luz", "Quiroga", 30111222, "quiroga@rec.test"),
            identity("Mariana Luz Sol", "Quiroga", 30111222, "quiroga@rec.test"),
            identity("Mariana", "Quirog", 30111222, "quiroga@rec.test"));

    Map<String, Object> expected = null;
    for (Map<String, Object> mismatch : mismatches) {
      String response =
          send(IDENTIFY, mismatch)
              .andExpect(status().isNotFound())
              .andExpect(header().string("Cache-Control", containsString("no-store")))
              .andReturn()
              .getResponse()
              .getContentAsString();
      Map<String, Object> body = new HashMap<>(JsonPath.<Map<String, Object>>read(response, "$"));
      body.remove("timestamp");
      if (expected == null) {
        expected = body;
      }
      assertThat(body).isEqualTo(expected);
    }
    send(IDENTIFY, identity("Mariana", "Quiroga", 30111222, "quiroga@rec.test"))
        .andExpect(status().isOk());

    assertThat(output.getAll())
        .doesNotContain("Quiroga", "quiroga@rec.test", "30111222", "39999999", "8765-4321");
  }

  @ParameterizedTest
  @ValueSource(strings = {SEARCH, IDENTIFY, BASE, "/%72eception/patients/search"})
  void anUnreadableBodyIsRejectedWithoutLoggingItsValues(String path, CapturedOutput output)
      throws Exception {
    mockMvc
        .perform(
            // Preserve the raw path under the application context.
            post(java.net.URI.create("/api" + path))
                .contextPath("/api")
                .with(reception())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"cardIdentity\":\"30.111.222\"}"))
        .andExpect(status().isBadRequest());

    assertThat(output.getAll()).doesNotContain("30.111.222");
  }

  // --- registration (REC-10) ---

  @Test
  void registerCreatesAPatientWithServerChosenValues() throws Exception {
    Map<String, Object> body = registration(40111222, "nueva@rec.test");
    body.put("firstName", "  Nora   Inés ");
    body.put("phone", "  11 1234-5678 ");
    body.put(
        "address",
        Map.of("street", "Mitre", "number", 10, "location", "Lanús", "province", "Buenos Aires"));
    body.put("id", 999999);
    body.put("role", "ADMIN");
    body.put("password", "ElegidaPorElCliente1!");
    body.put("admissionDate", "1999-01-01");

    String response =
        send(BASE, body)
            .andExpect(status().isCreated())
            .andExpect(header().string("Cache-Control", "no-store"))
            .andExpect(jsonPath("$.firstName").value("Nora Inés"))
            .andExpect(jsonPath("$.email").value("nueva@rec.test"))
            .andExpect(jsonPath("$.maskedCardIdentity").value("****1222"))
            .andExpect(jsonPath("$.length()").value(6))
            .andReturn()
            .getResponse()
            .getContentAsString();

    String temporaryPassword = JsonPath.read(response, "$.temporaryPassword");
    Patient stored = patientRepository.findByCardIdentity(40111222).orElseThrow();
    assertThat(stored.getId()).isNotEqualTo(999999L);
    assertThat(stored.getRole()).isEqualTo(Role.PATIENT);
    assertThat(stored.getAdmissionDate()).isEqualTo(TODAY);
    assertThat(stored.getPhone()).isEqualTo("11 1234-5678");
    assertThat(stored.getAddress().getStreet()).isEqualTo("Mitre");
    assertThat(stored.isMustChangePassword()).isTrue();
    assertThat(passwordEncoder.matches(temporaryPassword, stored.getPassword())).isTrue();

    send(SEARCH, Map.of("cardIdentity", 40111222))
        .andExpect(jsonPath("$.results[0].temporaryPassword").doesNotExist());
    String login =
        mockMvc
            .perform(
                post("/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            Map.of("email", "nueva@rec.test", "password", temporaryPassword))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.mustChangePassword").value(true))
            .andReturn()
            .getResponse()
            .getContentAsString();
    mockMvc
        .perform(
            get("/appointments")
                .header("Authorization", "Bearer " + JsonPath.<String>read(login, "$.token")))
        .andExpect(status().isForbidden());
  }

  @ParameterizedTest
  @CsvSource({
    "40000001,libre@rec.test",
    "49999999,ficha@rec.test",
    "49999999,FICHA@REC.TEST",
    "49999999,staff@rec.test",
    "40000001,ficha@rec.test"
  })
  void anyDniOrEmailAlreadyInUseGetsOneGenericConflictAndStoresNothing(int dni, String email)
      throws Exception {
    patient("Ficha", "Previa", 40000001, "ficha@rec.test", null);
    staff("staff@rec.test");
    long users = userRepository.count();

    send(BASE, registration(dni, email))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.error").value("Recurso duplicado"))
        .andExpect(jsonPath("$.message").value(CONFLICT))
        .andExpect(jsonPath("$.fieldErrors").doesNotExist());

    assertThat(userRepository.count()).isEqualTo(users);
  }

  @ParameterizedTest
  @CsvSource({
    "firstName,''",
    "firstName,A",
    "lastName,'   '",
    "cardIdentity,0",
    "email,no-es-un-correo",
    "email,''",
    "phone,1234567",
    "phone,''"
  })
  void registerRejectsInvalidDataAndStoresNothing(String field, String value) throws Exception {
    Map<String, Object> body = registration(40111222, "nueva@rec.test");
    body.put(field, value);
    long users = userRepository.count();

    send(BASE, body)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fieldErrors." + field).exists());

    assertThat(userRepository.count()).isEqualTo(users);
  }

  @ParameterizedTest
  @NullSource
  @ValueSource(strings = {"\u2003\u2003\u2003", "\u00a0\u00a0"})
  void registerRequiresAPhoneThatIsNotOnlyUnicodeSpace(String phone) throws Exception {
    Map<String, Object> body = registration(40111222, "nueva@rec.test");
    body.put("phone", phone);

    send(BASE, body)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fieldErrors.phone").exists());

    assertThat(patientRepository.findByCardIdentity(40111222)).isEmpty();
  }

  @ParameterizedTest
  @ValueSource(strings = {"street", "location", "province"})
  void registerRejectsAnAddressLongerThanItsColumn(String field) throws Exception {
    Map<String, Object> address =
        new HashMap<>(
            Map.of("street", "Mitre", "number", 10, "location", "Lanús", "province", "BA"));
    address.put(field, "x".repeat(256));
    Map<String, Object> body = registration(40111222, "nueva@rec.test");
    body.put("address", address);

    send(BASE, body)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fieldErrors['address." + field + "']").exists());
    assertThat(patientRepository.findByCardIdentity(40111222)).isEmpty();

    address.put(field, "x".repeat(255));
    send(BASE, body).andExpect(status().isCreated());
  }

  @ParameterizedTest
  @ValueSource(strings = {"A\u00a0", "\u0301\u0301", "--"})
  void aNameNeedsTwoLetters(String name) throws Exception {
    Map<String, Object> body = registration(40111222, "nueva@rec.test");
    body.put("firstName", name);

    send(BASE, body)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fieldErrors.firstName").exists());
  }

  @Test
  void searchDoesNotCountAPastedSpaceAsACharacter() throws Exception {
    send(SEARCH, Map.of("firstName", "A\u00a0", "lastName", "Sosa"))
        .andExpect(status().isBadRequest());
  }

  @Test
  void aNameWithoutLettersNeverConfirmsAnIdentity() throws Exception {
    patient("\u0301\u0301", "\u0301\u0301", 30111222, "marks@rec.test", null);

    send(IDENTIFY, identity("\u0301", "\u0301", 30111222, "marks@rec.test"))
        .andExpect(status().isNotFound());
  }

  @Test
  void registerStoresTheEmailInLowerCaseSoThatVariantsCollide() throws Exception {
    send(BASE, registration(40111222, "Nueva@Rec.Test"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.email").value("nueva@rec.test"));
  }

  @Test
  void requestsAndTheOneTimePasswordStayOutOfToString() {
    assertThat(
            List.of(
                    new ReceptionPatientSearchRequestDTO(30111222, "Nora", "Quiroga"),
                    new ReceptionPatientIdentificationRequestDTO(
                        "Nora", "Quiroga", 30111222, "nora@rec.test"),
                    new ReceptionPatientRegistrationRequestDTO(
                        "Nora", "Quiroga", 30111222, "nora@rec.test", "11 1234-5678", null),
                    new ReceptionPatientRegistrationResponseDTO(
                        1L, "Nora", "Quiroga", "nora@rec.test", "****1222", "Secreta-123"))
                .toString())
        .doesNotContain("Nora", "Quiroga", "30111222", "nora@rec.test", "1234", "Secreta");
  }

  private ResultActions send(String path, Map<String, ?> body) throws Exception {
    return mockMvc.perform(
        post(path)
            .with(reception())
            .contentType(MediaType.APPLICATION_JSON)
            .content(objectMapper.writeValueAsString(body)));
  }

  private static RequestPostProcessor reception() {
    SecurityContext context = SecurityContextHolder.createEmptyContext();
    var authentication = AppUserAuthentication.of("desk@rec.test", Role.RECEPTIONIST);
    ((User) authentication.getPrincipal()).setId(20L);
    context.setAuthentication(authentication);
    return SecurityMockMvcRequestPostProcessors.securityContext(context);
  }

  private static Map<String, Object> identity(
      String firstName, String lastName, int dni, String email) {
    return Map.of(
        "firstName", firstName, "lastName", lastName, "cardIdentity", dni, "email", email);
  }

  private static Map<String, Object> registration(int dni, String email) {
    Map<String, Object> body = new HashMap<>();
    body.put("firstName", "Nora");
    body.put("lastName", "Sosa");
    body.put("cardIdentity", dni);
    body.put("email", email);
    body.put("phone", "11 1234-5678");
    return body;
  }

  private Patient patient(String firstName, String lastName, int dni, String email, String phone) {
    Patient patient = new Patient();
    patient.setFirstName(firstName);
    patient.setLastName(lastName);
    patient.setCardIdentity(dni);
    patient.setEmail(email);
    patient.setPhone(phone);
    patient.setPassword("unused");
    patient.setRole(Role.PATIENT);
    patient.setAdmissionDate(TODAY);
    return patientRepository.saveAndFlush(patient);
  }

  private void staff(String email) {
    User user = new User();
    user.setFirstName("Staff");
    user.setLastName("Account");
    user.setEmail(email);
    user.setPassword("unused");
    user.setRole(Role.ADMIN);
    userRepository.saveAndFlush(user);
  }
}
