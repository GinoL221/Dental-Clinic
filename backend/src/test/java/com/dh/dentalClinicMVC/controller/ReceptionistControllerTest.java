package com.dh.dentalClinicMVC.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.configuration.JwtService;
import com.dh.dentalClinicMVC.dto.ReceptionistResponseDTO;
import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.repository.IUserRepository;
import com.dh.dentalClinicMVC.service.impl.UserPasswordPolicy;
import com.jayway.jsonpath.JsonPath;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

/** ADMIN creates and lists reception accounts (REC-01). */
@SpringBootTest(properties = "app.rate-limit.auth.enabled=false")
@AutoConfigureMockMvc
@ExtendWith(OutputCaptureExtension.class)
@Transactional
class ReceptionistControllerTest {

  private static final String BODY =
      "{\"firstName\":\"Rita\",\"lastName\":\"Sol\",\"email\":\"rita@test.com\"}";

  @Autowired private MockMvc mockMvc;
  @Autowired private IUserRepository userRepository;
  @Autowired private PasswordEncoder passwordEncoder;
  @Autowired private JwtService jwtService;

  @Test
  void createReturnsTheTemporaryPasswordOnceAndStoresAReceptionist() throws Exception {
    String response =
        create(admin(), BODY)
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();

    Map<String, Object> body = JsonPath.read(response, "$");
    assertEquals(
        Set.of("id", "firstName", "lastName", "email", "temporaryPassword"), body.keySet());
    assertEquals("Rita", body.get("firstName"));
    assertEquals("Sol", body.get("lastName"));
    assertEquals("rita@test.com", body.get("email"));

    User stored = userRepository.findByEmail("rita@test.com").orElseThrow();
    assertEquals(User.class, stored.getClass());
    assertEquals(Role.RECEPTIONIST, stored.getRole());
    assertTrue(stored.isMustChangePassword());
    assertTrue(
        passwordEncoder.matches((String) body.get("temporaryPassword"), stored.getPassword()));
  }

  @Test
  void roleIdAndPasswordInTheRequestHaveNoEffect() throws Exception {
    String admin = admin();
    Long adminId = userRepository.findByEmail("admin@test.com").orElseThrow().getId();

    create(
            admin,
            "{\"firstName\":\"Rita\",\"lastName\":\"Sol\",\"email\":\"rita@test.com\","
                + "\"id\":"
                + adminId
                + ",\"role\":\"ADMIN\",\"password\":\"Chosen123!\","
                + "\"mustChangePassword\":false}")
        .andExpect(status().isCreated());

    User stored = userRepository.findByEmail("rita@test.com").orElseThrow();
    assertFalse(adminId.equals(stored.getId()));
    assertEquals(Role.RECEPTIONIST, stored.getRole());
    assertTrue(stored.isMustChangePassword());
    assertFalse(passwordEncoder.matches("Chosen123!", stored.getPassword()));
    assertEquals(Role.ADMIN, userRepository.findById(adminId).orElseThrow().getRole());
  }

  @ParameterizedTest
  @CsvSource({
    "'', Sol, rita@test.com, firstName",
    "R, Sol, rita@test.com, firstName",
    "Rita, '', rita@test.com, lastName",
    "Rita, S, rita@test.com, lastName",
    "Rita, Sol, '', email",
    "Rita, Sol, not-an-email, email"
  })
  void invalidDataIsRejectedAndNothingIsStored(
      String firstName, String lastName, String email, String field) throws Exception {
    String admin = admin();
    long before = userRepository.count();

    create(
            admin,
            "{\"firstName\":\"%s\",\"lastName\":\"%s\",\"email\":\"%s\"}"
                .formatted(firstName, lastName, email))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fieldErrors." + field).exists());

    assertEquals(before, userRepository.count());
  }

  @ParameterizedTest
  @ValueSource(
      strings = {"admin@test.com", "desk@test.com", "dentist@test.com", "patient@test.com"})
  void duplicateEmailOfAnyUserIsRejectedLikeADentistOne(String email) throws Exception {
    String admin = admin();
    user("Delia", "Desk", "desk@test.com", Role.RECEPTIONIST);
    dentist();
    patient();
    long before = userRepository.count();

    create(admin, "{\"firstName\":\"Rita\",\"lastName\":\"Sol\",\"email\":\"" + email + "\"}")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.status").value(409))
        .andExpect(jsonPath("$.error").value("Recurso duplicado"))
        .andExpect(jsonPath("$.message").value("El email ya está registrado"))
        .andExpect(jsonPath("$.path").value("/receptionists"))
        .andExpect(jsonPath("$.temporaryPassword").doesNotExist());

    assertEquals(before, userRepository.count());
  }

  @Test
  void dentistDuplicateEmailHasTheExpectedShape() throws Exception {
    String admin = admin();
    dentist();

    mockMvc
        .perform(
            post("/dentists")
                .header("Authorization", admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"firstName\":\"Ana\",\"lastName\":\"Paz\",\"email\":\"dentist@test.com\","
                        + "\"registrationNumber\":999}"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.error").value("Recurso duplicado"))
        .andExpect(jsonPath("$.message").value("El email ya está registrado"));
  }

  @Test
  void listHasOnlyReceptionistsOrderedByLastNameFirstNameAndId() throws Exception {
    String admin = admin();
    dentist();
    patient();
    User zoe = user("Zoe", "Alva", "zoe@test.com", Role.RECEPTIONIST);
    User last = user("Ana", "Zarate", "last@test.com", Role.RECEPTIONIST);
    User first = user("Ana", "Alva", "ana1@test.com", Role.RECEPTIONIST);
    User twin = user("Ana", "Alva", "ana2@test.com", Role.RECEPTIONIST);

    String response =
        mockMvc
            .perform(get("/receptionists").header("Authorization", admin))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();

    List<Map<String, Object>> list = JsonPath.read(response, "$");
    assertEquals(
        List.of("ana1@test.com", "ana2@test.com", "zoe@test.com", "last@test.com"),
        list.stream().map(r -> r.get("email")).toList());
    assertEquals(
        List.of(first.getId(), twin.getId(), zoe.getId(), last.getId()),
        list.stream().map(r -> ((Number) r.get("id")).longValue()).toList());
    list.forEach(r -> assertEquals(Set.of("id", "firstName", "lastName", "email"), r.keySet()));
  }

  @Test
  void anonymousGetsUnauthorized() throws Exception {
    mockMvc.perform(get("/receptionists")).andExpect(status().isUnauthorized());
    mockMvc
        .perform(post("/receptionists").contentType(MediaType.APPLICATION_JSON).content(BODY))
        .andExpect(status().isUnauthorized());

    assertTrue(userRepository.findByEmail("rita@test.com").isEmpty());
  }

  @ParameterizedTest
  @EnumSource(
      value = Role.class,
      names = {"DENTIST", "PATIENT", "RECEPTIONIST"})
  void otherRolesAreForbidden(Role role) throws Exception {
    User caller =
        switch (role) {
          case DENTIST -> dentist();
          case PATIENT -> patient();
          default -> user("Delia", "Desk", "desk@test.com", role);
        };

    mockMvc
        .perform(get("/receptionists").header("Authorization", bearer(caller)))
        .andExpect(status().isForbidden());
    create(bearer(caller), BODY).andExpect(status().isForbidden());

    assertTrue(userRepository.findByEmail("rita@test.com").isEmpty());
  }

  @Test
  void newAccountMustChangeTheTemporaryPasswordAndThenWorks(CapturedOutput output)
      throws Exception {
    String admin = admin();
    String temporary =
        JsonPath.read(
            create(admin, BODY)
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString(),
            "$.temporaryPassword");

    String token = login(temporary, true);
    me(token).andExpect(jsonPath("$.mustChangePassword").value(true));
    mockMvc
        .perform(
            post("/auth/change-password")
                .header("Authorization", token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"currentPassword\":\"%s\",\"newPassword\":\"Changed123!\"}"
                        .formatted(temporary)))
        .andExpect(status().isNoContent());

    String renewed = login("Changed123!", false);
    mockMvc
        .perform(get("/auth/me").header("Authorization", token))
        .andExpect(status().isUnauthorized());
    mockMvc
        .perform(
            post("/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"rita@test.com\",\"password\":\"%s\"}".formatted(temporary)))
        .andExpect(status().isUnauthorized());
    me(renewed)
        .andExpect(jsonPath("$.mustChangePassword").value(false))
        .andExpect(jsonPath("$.role").value("RECEPTIONIST"));

    String list =
        mockMvc
            .perform(get("/receptionists").header("Authorization", admin))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertFalse(list.contains(temporary));
    assertFalse(list.contains("temporaryPassword"));
    // Positive control: the capture does see application logging.
    assertTrue(output.getAll().contains("Password changed successfully"));
    assertFalse(output.getAll().contains(temporary));
  }

  @Test
  void printingACreationResultNeverShowsThePassword() {
    assertFalse(
        new ReceptionistResponseDTO(1L, "Rita", "Sol", "rita@test.com", "S3cret!")
            .toString()
            .contains("S3cret!"));
    assertFalse(
        new UserPasswordPolicy.PasswordResolution("S3cret!", "h4sh", true)
            .toString()
            .matches(".*(S3cret!|h4sh).*"));
  }

  @Test
  void resetReplacesThePasswordClosesSessionsAndForcesAChange(CapturedOutput output)
      throws Exception {
    String admin = admin();
    User rita = user("Rita", "Sol", "rita@test.com", Role.RECEPTIONIST);
    String oldSession = login("Secret123!", false);

    String response =
        reset(admin, rita.getId())
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();

    Map<String, Object> body = JsonPath.read(response, "$");
    assertEquals(
        Set.of("id", "firstName", "lastName", "email", "temporaryPassword"), body.keySet());
    assertEquals("rita@test.com", body.get("email"));
    String temporary = (String) body.get("temporaryPassword");

    mockMvc
        .perform(get("/auth/me").header("Authorization", oldSession))
        .andExpect(status().isUnauthorized());
    mockMvc
        .perform(
            post("/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"rita@test.com\",\"password\":\"Secret123!\"}"))
        .andExpect(status().isUnauthorized());
    String renewed = login(temporary, true);
    me(renewed).andExpect(jsonPath("$.mustChangePassword").value(true));

    // Positive control: the capture does see application logging.
    assertTrue(output.getAll().contains("Temporary password regenerated"));
    assertFalse(output.getAll().contains(temporary));
  }

  @Test
  void eachResetInvalidatesThePreviousPassword() throws Exception {
    String admin = admin();
    User rita = user("Rita", "Sol", "rita@test.com", Role.RECEPTIONIST);

    String first = temporaryPassword(reset(admin, rita.getId()));
    String second = temporaryPassword(reset(admin, rita.getId()));

    String stored = userRepository.findById(rita.getId()).orElseThrow().getPassword();
    assertFalse(passwordEncoder.matches(first, stored));
    assertTrue(passwordEncoder.matches(second, stored));
  }

  @ParameterizedTest
  @ValueSource(strings = {"ADMIN", "DENTIST", "PATIENT"})
  void resetOfAnyOtherKindOfAccountIsNotFoundAndLeavesItUntouched(Role role) throws Exception {
    String admin = admin();
    User target =
        switch (role) {
          case DENTIST -> dentist();
          case PATIENT -> patient();
          default -> user("Otra", "Admin", "other-admin@test.com", role);
        };
    String password = target.getPassword();
    int tokenVersion = target.getTokenVersion();

    reset(admin, target.getId())
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.temporaryPassword").doesNotExist());

    User stored = userRepository.findById(target.getId()).orElseThrow();
    assertEquals(password, stored.getPassword());
    assertEquals(tokenVersion, stored.getTokenVersion());
    assertFalse(stored.isMustChangePassword());
  }

  @Test
  void resetOfTheCallingAdminIsNotFound() throws Exception {
    String admin = admin();
    Long id = userRepository.findByEmail("admin@test.com").orElseThrow().getId();

    reset(admin, id).andExpect(status().isNotFound());

    mockMvc
        .perform(get("/receptionists").header("Authorization", admin))
        .andExpect(status().isOk());
  }

  @Test
  void resetOfAnUnknownIdIsNotFound() throws Exception {
    reset(admin(), 999_999L).andExpect(status().isNotFound());
  }

  @Test
  void anonymousCannotReset() throws Exception {
    User rita = user("Rita", "Sol", "rita@test.com", Role.RECEPTIONIST);
    String password = rita.getPassword();

    mockMvc
        .perform(post("/receptionists/{id}/temporary-password", rita.getId()))
        .andExpect(status().isUnauthorized());

    assertEquals(password, userRepository.findById(rita.getId()).orElseThrow().getPassword());
  }

  @ParameterizedTest
  @EnumSource(
      value = Role.class,
      names = {"DENTIST", "PATIENT", "RECEPTIONIST"})
  void otherRolesCannotReset(Role role) throws Exception {
    User rita = user("Rita", "Sol", "rita@test.com", Role.RECEPTIONIST);
    String password = rita.getPassword();
    User caller =
        switch (role) {
          case DENTIST -> dentist();
          case PATIENT -> patient();
          default -> rita;
        };

    reset(bearer(caller), rita.getId()).andExpect(status().isForbidden());

    assertEquals(password, userRepository.findById(rita.getId()).orElseThrow().getPassword());
  }

  @Test
  void namesAndEmailAtTheColumnLengthAreAccepted() throws Exception {
    String name = "a".repeat(255);
    String email = emailOfLength(255);

    create(
            admin(),
            "{\"firstName\":\"%s\",\"lastName\":\"%s\",\"email\":\"%s\"}"
                .formatted(name, name, email))
        .andExpect(status().isCreated());

    assertTrue(userRepository.findByEmail(email).isPresent());
  }

  @ParameterizedTest
  @ValueSource(strings = {"firstName", "lastName", "email"})
  void valuesLongerThanTheColumnAreAFieldError(String field) throws Exception {
    String admin = admin();
    long before = userRepository.count();
    String firstName = field.equals("firstName") ? "a".repeat(256) : "Rita";
    String lastName = field.equals("lastName") ? "a".repeat(256) : "Sol";
    String email = field.equals("email") ? emailOfLength(256) : "rita@test.com";

    create(
            admin,
            "{\"firstName\":\"%s\",\"lastName\":\"%s\",\"email\":\"%s\"}"
                .formatted(firstName, lastName, email))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fieldErrors." + field).exists());

    assertEquals(before, userRepository.count());
  }

  /** A syntactically valid address: 64-character local part and dot-separated domain labels. */
  private static String emailOfLength(int length) {
    String label = "d".repeat(50);
    String head = "a".repeat(64) + "@" + (label + ".").repeat(3);
    return head + "e".repeat(length - head.length() - 4) + ".com";
  }

  private ResultActions reset(String bearer, Long id) throws Exception {
    return mockMvc.perform(
        post("/receptionists/{id}/temporary-password", id).header("Authorization", bearer));
  }

  private String temporaryPassword(ResultActions result) throws Exception {
    return JsonPath.read(
        result.andExpect(status().isOk()).andReturn().getResponse().getContentAsString(),
        "$.temporaryPassword");
  }

  private ResultActions create(String bearer, String body) throws Exception {
    return mockMvc.perform(
        post("/receptionists")
            .header("Authorization", bearer)
            .contentType(MediaType.APPLICATION_JSON)
            .content(body));
  }

  private ResultActions me(String bearer) throws Exception {
    return mockMvc
        .perform(get("/auth/me").header("Authorization", bearer))
        .andExpect(status().isOk());
  }

  private String login(String password, boolean mustChangePassword) throws Exception {
    String response =
        mockMvc
            .perform(
                post("/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        "{\"email\":\"rita@test.com\",\"password\":\"%s\"}".formatted(password)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.mustChangePassword").value(mustChangePassword))
            .andReturn()
            .getResponse()
            .getContentAsString();
    return "Bearer " + JsonPath.<String>read(response, "$.token");
  }

  private String admin() {
    return bearer(user("Ada", "Admin", "admin@test.com", Role.ADMIN));
  }

  private String bearer(User user) {
    return "Bearer " + jwtService.generateToken(user);
  }

  private User user(String firstName, String lastName, String email, Role role) {
    return save(new User(), firstName, lastName, email, role);
  }

  private User dentist() {
    Dentist dentist = new Dentist();
    dentist.setRegistrationNumber(123);
    return save(dentist, "Dora", "Diente", "dentist@test.com", Role.DENTIST);
  }

  private User patient() {
    Patient patient = new Patient();
    patient.setCardIdentity(456);
    patient.setAdmissionDate(LocalDate.of(2025, 1, 1));
    return save(patient, "Pablo", "Paciente", "patient@test.com", Role.PATIENT);
  }

  private User save(User user, String firstName, String lastName, String email, Role role) {
    user.setFirstName(firstName);
    user.setLastName(lastName);
    user.setEmail(email);
    user.setPassword(passwordEncoder.encode("Secret123!"));
    user.setRole(role);
    return userRepository.save(user);
  }
}
