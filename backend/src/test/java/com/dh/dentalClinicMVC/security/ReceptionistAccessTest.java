package com.dh.dentalClinicMVC.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.configuration.JwtService;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.repository.IUserRepository;
import com.dh.dentalClinicMVC.support.AppUserAuthentication;
import com.jayway.jsonpath.JsonPath;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/** What a receptionist reaches: a session and the reception patient endpoints (REC-01, 08-10). */
@SpringBootTest(properties = "app.rate-limit.auth.enabled=false")
@AutoConfigureMockMvc
@Transactional
class ReceptionistAccessTest {

  private static final String EMAIL = "reception@test.com";
  private static final String PASSWORD = "Reception123!";

  private static final String APPOINTMENT =
      "{\"dentistId\":1,\"patientId\":1,\"date\":\"2030-01-07\",\"time\":\"10:00\"}";
  private static final String PATIENT =
      "{\"firstName\":\"Ana\",\"lastName\":\"Paz\",\"email\":\"ana@test.com\","
          + "\"phone\":\"1112345678\",\"cardIdentity\":123,\"admissionDate\":\"2025-01-01\"}";
  private static final String DENTIST =
      "{\"firstName\":\"Ana\",\"lastName\":\"Paz\",\"email\":\"ana@test.com\","
          + "\"registrationNumber\":123}";
  private static final String SPECIALTY = "{\"name\":\"Ortodoncia\"}";
  private static final String TREATMENT =
      "{\"name\":\"Control\",\"specialtyId\":1,\"durations\":[30],\"directBooking\":false,"
          + "\"active\":true}";
  private static final String RECEPTIONIST =
      "{\"firstName\":\"Ana\",\"lastName\":\"Paz\",\"email\":\"ana@test.com\"}";

  /** Endpoints open to any authenticated user or to anonymous visitors. */
  private static final Set<String> OPEN_ENDPOINTS =
      Set.of(
          "GET /auth/me",
          "POST /auth/change-password",
          "POST /auth/logout",
          "POST /auth/login",
          "POST /auth/register",
          "POST /auth/register/demo",
          "GET /auth/demo-config");

  /** Reception endpoints: RECEPTIONIST and ADMIN only, with the status each one gets. */
  static Stream<Arguments> receptionEndpoints() {
    return Stream.of(
        Arguments.of(
            "POST",
            "/reception/patients",
            "{\"firstName\":\"Ana\",\"lastName\":\"Paz\",\"email\":\"ana@test.com\","
                + "\"phone\":\"1112345678\",\"cardIdentity\":123}",
            201),
        Arguments.of("POST", "/reception/patients/search", "{\"cardIdentity\":123}", 200),
        Arguments.of(
            "POST",
            "/reception/patients/identify",
            "{\"firstName\":\"Ana\",\"lastName\":\"Paz\",\"cardIdentity\":123,"
                + "\"email\":\"ana@test.com\"}",
            404),
        Arguments.of("GET", "/reception/agenda", "", 200),
        Arguments.of("GET", "/reception/treatments", "", 200),
        // 400: reception passes the role check and then misses the parameters.
        Arguments.of("GET", "/reception/patients/{patientId}/slots", "", 400),
        Arguments.of("POST", "/reception/patients/{patientId}/appointments", "{}", 400),
        // Also 403 for reception until it identifies the patient; see
        // ReceptionAgendaControllerTest.
        Arguments.of("GET", "/reception/patients/{patientId}/appointments", "", 403));
  }

  @ParameterizedTest(name = "{0} {1}")
  @MethodSource("receptionEndpoints")
  void onlyReceptionAndAdministrationUseTheReceptionEndpoints(
      String method, String path, String body, int allowed) throws Exception {
    String url = path.replaceAll("\\{[^}]+}", "1");
    for (Role role : Role.values()) {
      boolean permitted = role == Role.RECEPTIONIST || role == Role.ADMIN;
      // A forbidden role is refused before its body is looked at.
      for (String content : permitted ? List.of(body) : List.of(body, "{}")) {
        mockMvc
            .perform(
                request(HttpMethod.valueOf(method), url)
                    .with(authAs(role))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(content))
            .andExpect(status().is(permitted ? allowed : 403));
      }
      // Lets the next permitted role register the same patient again.
      userRepository.findByEmail("ana@test.com").ifPresent(userRepository::delete);
      userRepository.flush();
    }

    mockMvc
        .perform(
            request(HttpMethod.valueOf(method), url)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isUnauthorized());
  }

  private static RequestPostProcessor authAs(Role role) {
    SecurityContext context = SecurityContextHolder.createEmptyContext();
    var authentication = AppUserAuthentication.of("role@test.com", role);
    ((User) authentication.getPrincipal()).setId(20L);
    context.setAuthentication(authentication);
    return SecurityMockMvcRequestPostProcessors.securityContext(context);
  }

  @Autowired private MockMvc mockMvc;
  @Autowired private IUserRepository userRepository;
  @Autowired private PasswordEncoder passwordEncoder;
  @Autowired private JwtService jwtService;

  @Autowired
  @Qualifier("requestMappingHandlerMapping")
  private RequestMappingHandlerMapping handlerMapping;

  static Stream<Arguments> forbiddenEndpoints() {
    return Stream.of(
        endpoint("GET", "/appointments", null),
        endpoint("POST", "/appointments", APPOINTMENT),
        endpoint("GET", "/appointments/availability?dentistId=1&date=2030-01-07", null),
        endpoint("GET", "/appointments/search", null),
        endpoint("GET", "/appointments/{id}", null),
        endpoint("PUT", "/appointments/{id}", APPOINTMENT),
        endpoint("DELETE", "/appointments/{id}", null),
        endpoint("PATCH", "/appointments/{id}/cancel", null),
        endpoint("PATCH", "/appointments/{id}/status", "{\"status\":\"CANCELLED\"}"),
        endpoint("GET", "/patients", null),
        endpoint("POST", "/patients", PATIENT),
        endpoint("POST", "/patients/{id}/temporary-password", null),
        endpoint("GET", "/patients/{id}", null),
        endpoint("PUT", "/patients/{id}", PATIENT),
        endpoint("DELETE", "/patients/{id}", null),
        endpoint("GET", "/patients/check-email?email=ana@test.com", null),
        endpoint("GET", "/patients/check-card-identity?cardIdentity=123", null),
        endpoint("GET", "/dentists", null),
        endpoint("POST", "/dentists", DENTIST),
        endpoint("GET", "/dentists/{id}", null),
        endpoint("PUT", "/dentists/{id}", DENTIST),
        endpoint("DELETE", "/dentists/{id}", null),
        endpoint("GET", "/dentists/registration/{registrationNumber}", null),
        endpoint("GET", "/dentists/check-email?email=ana@test.com", null),
        endpoint("GET", "/dentists/check-registration?registrationNumber=123", null),
        endpoint("GET", "/specialties", null),
        endpoint("POST", "/specialties", SPECIALTY),
        endpoint("GET", "/specialties/{id}", null),
        endpoint("PUT", "/specialties/{id}", SPECIALTY),
        endpoint("DELETE", "/specialties/{id}", null),
        endpoint("POST", "/specialties/dentists/{dentistId}/specialties/{specialtyId}", null),
        endpoint("DELETE", "/specialties/dentists/{dentistId}/specialties/{specialtyId}", null),
        endpoint("GET", "/specialties/dentists/{dentistId}/specialties", null),
        endpoint("GET", "/treatments", null),
        endpoint("GET", "/treatments/bookable", null),
        endpoint("POST", "/treatments", TREATMENT),
        endpoint("PUT", "/treatments/{id}", TREATMENT),
        endpoint("PUT", "/treatments/{id}/dentists/{dentistId}", null),
        endpoint("DELETE", "/treatments/{id}/dentists/{dentistId}", null),
        endpoint("GET", "/dashboard/snapshot", null),
        endpoint("GET", "/receptionists", null),
        endpoint("POST", "/receptionists", RECEPTIONIST),
        endpoint("POST", "/receptionists/{id}/temporary-password", null),
        endpoint("GET", "/auth/check-email?email=ana@test.com", null),
        endpoint("HEAD", "/auth/check-email?email=ana@test.com", null),
        // No controller lives under /admin; the URL rule itself must deny.
        endpoint("GET", "/admin/anything", null),
        endpoint("POST", "/admin/anything", null));
  }

  private static Arguments endpoint(String method, String path, String body) {
    return Arguments.of(method, path, body);
  }

  @ParameterizedTest(name = "{0} {1}")
  @MethodSource("forbiddenEndpoints")
  void receptionistIsForbidden(String method, String path, String body) throws Exception {
    String url = path.replaceAll("\\{[^}]+}", "1");
    MockHttpServletRequestBuilder call =
        request(HttpMethod.valueOf(method), url).header("Authorization", bearer(receptionist()));
    if (body != null) {
      call.contentType(MediaType.APPLICATION_JSON).content(body);
    }

    mockMvc.perform(call).andExpect(status().isForbidden());
  }

  @Test
  void everyMappedEndpointIsClassified() {
    Set<String> mapped =
        handlerMapping.getHandlerMethods().entrySet().stream()
            .filter(e -> e.getValue().getBeanType().getName().startsWith("com.dh."))
            .flatMap(
                e ->
                    methodNames(e.getKey())
                        .flatMap(
                            method ->
                                e.getKey().getPatternValues().stream()
                                    .map(pattern -> method + " " + pattern)))
            .collect(Collectors.toCollection(TreeSet::new));
    Set<String> classified =
        forbiddenEndpoints()
            .map(a -> a.get()[0] + " " + ((String) a.get()[1]).replaceAll("\\?.*", ""))
            .filter(e -> !e.contains("/admin/") && !e.startsWith("HEAD "))
            .collect(Collectors.toCollection(TreeSet::new));
    classified.addAll(OPEN_ENDPOINTS);
    receptionEndpoints().forEach(a -> classified.add(a.get()[0] + " " + a.get()[1]));

    assertEquals(mapped, classified);
  }

  /** A mapping without a method answers every method, so it must be classified too. */
  private static Stream<String> methodNames(RequestMappingInfo mapping) {
    Set<RequestMethod> methods = mapping.getMethodsCondition().getMethods();
    return methods.isEmpty() ? Stream.of("ANY") : methods.stream().map(Enum::name);
  }

  @Test
  void receptionistLogsInReadsSessionChangesPasswordAndLogsOut() throws Exception {
    receptionist();

    String token = login(PASSWORD);
    mockMvc
        .perform(get("/auth/me").header("Authorization", token))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.email").value(EMAIL))
        .andExpect(jsonPath("$.role").value("RECEPTIONIST"));
    mockMvc
        .perform(
            post("/auth/change-password")
                .header("Authorization", token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"currentPassword\":\"" + PASSWORD + "\",\"newPassword\":\"Changed123!\"}"))
        .andExpect(status().isNoContent());

    String renewed = login("Changed123!");
    mockMvc
        .perform(post("/auth/logout").header("Authorization", renewed))
        .andExpect(status().isNoContent());
    mockMvc
        .perform(get("/auth/me").header("Authorization", renewed))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void publicRegistrationCannotCreateAReceptionist() throws Exception {
    mockMvc
        .perform(
            post("/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"firstName\":\"Rita\",\"lastName\":\"Sol\",\"email\":\"rita@test.com\","
                        + "\"password\":\"Secret123!\",\"phone\":\"1112345678\",\"cardIdentity\":4567,"
                        + "\"role\":\"RECEPTIONIST\"}"))
        .andExpect(status().isBadRequest())
        .andExpect(
            jsonPath("$.message")
                .value("El registro público solo permite crear cuentas de pacientes"));

    assertEquals(false, userRepository.findByEmail("rita@test.com").isPresent());
  }

  private String login(String password) throws Exception {
    String response =
        mockMvc
            .perform(
                post("/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"email\":\"" + EMAIL + "\",\"password\":\"" + password + "\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.role").value("RECEPTIONIST"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    return "Bearer " + JsonPath.<String>read(response, "$.token");
  }

  private User receptionist() {
    User user = new User();
    user.setFirstName("Rita");
    user.setLastName("Recepción");
    user.setEmail(EMAIL);
    user.setPassword(passwordEncoder.encode(PASSWORD));
    user.setRole(Role.RECEPTIONIST);
    return userRepository.save(user);
  }

  private String bearer(User user) {
    return "Bearer " + jwtService.generateToken(user);
  }
}
