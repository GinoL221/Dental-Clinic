package com.dh.dentalClinicMVC.authentication;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.repository.IAddressRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.repository.IUserRepository;
import com.dh.dentalClinicMVC.support.WithMockAppUser;
import com.jayway.jsonpath.JsonPath;
import java.util.Map;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** HTTP contract of the server-owned demo mode: config, synthetic registration and gating. */
class DemoRegistrationTest {

  private static final String PUBLIC_REGISTRATION =
      "{\"firstName\":\"Visitante\",\"lastName\":\"Publico\",\"email\":\"visitor@test.com\","
          + "\"password\":\"secret123\",\"phone\":\"1112345678\",\"cardIdentity\":4242,"
          + "\"address\":{\"street\":\"Calle\",\"number\":1,\"location\":\"Loc\",\"province\":\"Prov\"}}";

  private static void expectConfig(MockMvc mockMvc, boolean demo, boolean reset) throws Exception {
    ResultActions result =
        mockMvc
            .perform(get("/auth/demo-config"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(3))
            .andExpect(jsonPath("$.demoMode").value(demo))
            .andExpect(jsonPath("$.demoResetEnabled").value(reset));
    if (demo) {
      result
          .andExpect(jsonPath("$.appointmentReasons.length()").value(4))
          .andExpect(jsonPath("$.appointmentReasons[0]").value("Control de rutina"))
          .andExpect(jsonPath("$.appointmentReasons[1]").value("Limpieza dental"))
          .andExpect(jsonPath("$.appointmentReasons[2]").value("Consulta de ortodoncia"))
          .andExpect(jsonPath("$.appointmentReasons[3]").value("Revisión general"));
    } else {
      result.andExpect(jsonPath("$.appointmentReasons").isEmpty());
    }
  }

  @Nested
  @SpringBootTest
  @AutoConfigureMockMvc
  @TestPropertySource(
      properties = {
        "spring.datasource.url=jdbc:h2:mem:demo-registration-on;DB_CLOSE_DELAY=-1",
        "app.demo.enabled=true",
        // Outside prod no reset is scheduled, whatever this property says.
        "app.demo.reset.enabled=true",
        "app.rate-limit.auth.enabled=false"
      })
  class DemoOn {
    @Autowired private MockMvc mockMvc;
    @Autowired private IUserRepository users;
    @Autowired private IPatientRepository patients;
    @Autowired private IAddressRepository addresses;
    @Autowired private JdbcTemplate jdbc;

    @Test
    void configExposesPolicyAndNoScheduledReset() throws Exception {
      expectConfig(mockMvc, true, false);
    }

    @Test
    void emptyRegistrationCreatesSyntheticPatientWhoseCredentialsLogIn() throws Exception {
      String first = registerDemo();
      String second = registerDemo();

      Map<String, Object> body = JsonPath.read(first, "$");
      assertThat(body).containsOnlyKeys("token", "role", "email", "password");
      assertThat(body).containsEntry("role", "PATIENT");
      String email = JsonPath.read(first, "$.email");
      String password = JsonPath.read(first, "$.password");
      assertThat(email).endsWith("@demo.invalid");
      assertThat(password.length()).isBetween(12, 72);
      assertThat(JsonPath.<String>read(second, "$.email")).isNotEqualTo(email);
      assertThat(JsonPath.<String>read(second, "$.password")).isNotEqualTo(password);

      Patient patient = patients.findByEmail(email).orElseThrow();
      Patient other = patients.findByEmail(JsonPath.read(second, "$.email")).orElseThrow();
      assertThat(patient.getRole()).isEqualTo(Role.PATIENT);
      assertThat(patient.isMustChangePassword()).isFalse();
      assertThat(patient.getPassword()).isNotEqualTo(password);
      assertThat(patient.getFirstName()).isNotBlank();
      assertThat(patient.getLastName()).isNotBlank();
      assertThat(patient.getAdmissionDate()).isNotNull();
      assertThat(patient.getCardIdentity()).isPositive().isNotEqualTo(other.getCardIdentity());
      assertThat(patient.getAddress().getStreet()).isNotBlank();
      assertThat(patient.getAddress().getNumber()).isPositive();
      assertThat(patient.getAddress().getLocation()).isNotBlank();
      assertThat(patient.getAddress().getProvince()).isNotBlank();
      // D3: a clearly fictitious phone, never taken from the visitor.
      assertThat(
              jdbc.queryForObject(
                  "SELECT phone FROM patients WHERE id = ?", String.class, patient.getId()))
          .isEqualTo("+54 11 0000-0000");

      mockMvc
          .perform(
              post("/auth/login")
                  .contentType(MediaType.APPLICATION_JSON)
                  .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.mustChangePassword").value(false));
      mockMvc
          .perform(
              get("/auth/me")
                  .header(
                      HttpHeaders.AUTHORIZATION,
                      "Bearer " + JsonPath.<String>read(first, "$.token")))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.email").value(email));
    }

    @Test
    void visitorInputIsRejectedWithoutPersisting() throws Exception {
      expectRejected(
          post("/auth/register/demo").contentType(MediaType.APPLICATION_JSON).content("{}"));
      expectRejected(
          post("/auth/register/demo")
              .contentType(MediaType.APPLICATION_JSON)
              .content(PUBLIC_REGISTRATION));
      expectRejected(post("/auth/register/demo?email=visitor@test.com"));
      expectRejected(
          post("/auth/register/demo")
              .contentType(MediaType.APPLICATION_FORM_URLENCODED)
              .content("email=visitor%40test.com"));
    }

    @Test
    void publicRegistrationIsRejectedWithoutPersisting() throws Exception {
      expectRejected(
          post("/auth/register")
              .contentType(MediaType.APPLICATION_JSON)
              .content(PUBLIC_REGISTRATION));
    }

    @Test
    @WithMockAppUser(role = Role.ADMIN)
    void administrativePatientCreationIsUnchanged() throws Exception {
      mockMvc
          .perform(
              post("/patients")
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      "{\"phone\":\"1112345678\",\"cardIdentity\":7001,\"firstName\":\"Alta\",\"lastName\":\"Admin\","
                          + "\"email\":\"admin-created@test.com\",\"admissionDate\":\"2026-01-05\"}"))
          .andExpect(status().isCreated());
    }

    private String registerDemo() throws Exception {
      return mockMvc
          .perform(post("/auth/register/demo"))
          .andExpect(status().isOk())
          .andExpect(
              header()
                  .string(
                      HttpHeaders.CACHE_CONTROL, org.hamcrest.Matchers.containsString("no-store")))
          .andReturn()
          .getResponse()
          .getContentAsString();
    }

    private void expectRejected(MockHttpServletRequestBuilder request) throws Exception {
      long userCount = users.count();
      long addressCount = addresses.count();
      mockMvc
          .perform(request)
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.status").value(400))
          .andExpect(jsonPath("$.message").isNotEmpty());
      assertThat(users.count()).isEqualTo(userCount);
      assertThat(addresses.count()).isEqualTo(addressCount);
    }
  }

  @Nested
  @SpringBootTest
  @AutoConfigureMockMvc
  @ActiveProfiles("prod")
  @TestPropertySource(
      properties = {
        "spring.datasource.url=jdbc:h2:mem:demo-registration-off;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=sa",
        "spring.flyway.enabled=false",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "app.jwt.secret=dGVzdFNlY3JldEtleUZvclRlc3RpbmdPbmx5MTIzNDU2Nzg=",
        "app.demo.enabled=false",
        "app.demo.reset.enabled=true",
        "app.rate-limit.auth.enabled=false"
      })
  class DemoOff {
    @Autowired private MockMvc mockMvc;
    @Autowired private IUserRepository users;

    @Test
    void configIsInertAndDemoRegistrationDoesNotExist() throws Exception {
      expectConfig(mockMvc, false, false);
      long userCount = users.count();
      mockMvc
          .perform(post("/auth/register/demo"))
          .andExpect(status().isNotFound())
          .andExpect(jsonPath("$.status").value(404));
      mockMvc
          .perform(
              post("/auth/register/demo").contentType(MediaType.APPLICATION_JSON).content("{}"))
          .andExpect(status().isNotFound());
      assertThat(users.count()).isEqualTo(userCount);
    }

    @Test
    void publicRegistrationKeepsWorking() throws Exception {
      mockMvc
          .perform(
              post("/auth/register")
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(PUBLIC_REGISTRATION))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.email").value("visitor@test.com"));
    }
  }

  @Nested
  @SpringBootTest
  @AutoConfigureMockMvc
  @ActiveProfiles("prod")
  @TestPropertySource(
      properties = {
        "spring.datasource.url=jdbc:h2:mem:demo-registration-reset;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=sa",
        "spring.flyway.enabled=false",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "app.jwt.secret=dGVzdFNlY3JldEtleUZvclRlc3RpbmdPbmx5MTIzNDU2Nzg=",
        "app.demo.enabled=true",
        "app.demo.reset.enabled=true"
      })
  class ScheduledReset {
    @Autowired private MockMvc mockMvc;

    @Test
    void configReportsTheActiveReset() throws Exception {
      expectConfig(mockMvc, true, true);
    }
  }

  @Nested
  @SpringBootTest
  @AutoConfigureMockMvc
  @ActiveProfiles("prod")
  @TestPropertySource(
      properties = {
        "spring.datasource.url=jdbc:h2:mem:demo-registration-no-cron;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=sa",
        "spring.flyway.enabled=false",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "app.jwt.secret=dGVzdFNlY3JldEtleUZvclRlc3RpbmdPbmx5MTIzNDU2Nzg=",
        "app.demo.enabled=true",
        "app.demo.reset.enabled=true",
        "app.demo.reset.cron=-"
      })
  class DisabledCron {
    @Autowired private MockMvc mockMvc;

    @Test
    void configDoesNotPromiseAResetThatNeverRuns() throws Exception {
      expectConfig(mockMvc, true, false);
    }
  }

  @Nested
  @SpringBootTest
  @AutoConfigureMockMvc
  @TestPropertySource(
      properties = {
        "spring.datasource.url=jdbc:h2:mem:demo-registration-limit;DB_CLOSE_DELAY=-1",
        "app.demo.enabled=true",
        "app.rate-limit.auth.enabled=true",
        "app.rate-limit.auth.max-requests=2",
        "app.rate-limit.bff-shared-secret=test-bff-secret"
      })
  class RateLimited {
    @Autowired private MockMvc mockMvc;
    @Autowired private IUserRepository users;

    @Test
    void demoRegistrationIsLimitedPerClientForwardedByTheBff() throws Exception {
      for (int i = 0; i < 2; i++) {
        mockMvc.perform(fromBff("203.0.113.10")).andExpect(status().isOk());
      }
      long userCount = users.count();

      mockMvc
          .perform(fromBff("203.0.113.10"))
          .andExpect(status().isTooManyRequests())
          .andExpect(header().exists(HttpHeaders.RETRY_AFTER))
          .andExpect(jsonPath("$.status").value(429));
      assertThat(users.count()).isEqualTo(userCount);
      mockMvc.perform(fromBff("203.0.113.11")).andExpect(status().isOk());
    }

    private MockHttpServletRequestBuilder fromBff(String clientIp) {
      return post("/auth/register/demo")
          .header("X-BFF-Auth", "test-bff-secret")
          .header("X-Client-IP", clientIp);
    }
  }
}
