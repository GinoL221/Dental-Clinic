package com.dh.dentalClinicMVC.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** Attempt limit on reception search and identification, per account (D8). */
@SpringBootTest(properties = "app.rate-limit.reception-patients.max-requests=3")
@AutoConfigureMockMvc
@ExtendWith(OutputCaptureExtension.class)
class ReceptionPatientRateLimitTest {

  private static final String SEARCH = "/reception/patients/search";
  private static final String IDENTIFY = "/reception/patients/identify";
  private static final String BY_DNI = "{\"cardIdentity\":38111222}";
  private static final String UNKNOWN =
      "{\"firstName\":\"Zulema\",\"lastName\":\"Quiroga\",\"cardIdentity\":38111222,"
          + "\"email\":\"zulema@limit.test\"}";
  // The limiter lives as long as the context: each test uses its own accounts.
  private static final AtomicLong ACCOUNTS = new AtomicLong(7000);

  @Autowired private MockMvc mockMvc;

  @MockitoSpyBean(name = "IPatientRepository")
  private IPatientRepository patients;

  @Test
  void searchAndIdentifyShareOneQuotaWhateverTheResult(CapturedOutput output) throws Exception {
    long desk = ACCOUNTS.incrementAndGet();
    send(SEARCH, BY_DNI, desk, Role.RECEPTIONIST).andExpect(status().isOk());
    send(IDENTIFY, UNKNOWN, desk, Role.RECEPTIONIST).andExpect(status().isNotFound());
    send(SEARCH, "{}", desk, Role.RECEPTIONIST).andExpect(status().isBadRequest());
    clearInvocations(patients);

    for (String path : new String[] {SEARCH, IDENTIFY}) {
      send(path, path.equals(SEARCH) ? BY_DNI : UNKNOWN, desk, Role.RECEPTIONIST)
          .andExpect(status().isTooManyRequests())
          .andExpect(header().exists("Retry-After"))
          .andExpect(jsonPath("$.status").value(429))
          .andExpect(jsonPath("$.error").value("Demasiadas solicitudes"))
          .andExpect(
              jsonPath("$.message").value(org.hamcrest.Matchers.startsWith("Demasiados intentos")))
          .andExpect(jsonPath("$.path").value(path));
    }

    verifyNoInteractions(patients);
    assertThat(output.getAll())
        .contains("account=" + desk + " count=3")
        .doesNotContain("38111222", "Zulema", "Quiroga", "zulema@limit.test");
  }

  @Test
  void eachAccountHasItsOwnQuotaAndAdminsAreLimitedToo() throws Exception {
    long admin = ACCOUNTS.incrementAndGet();
    for (int i = 0; i < 3; i++) {
      send(SEARCH, BY_DNI, admin, Role.ADMIN).andExpect(status().isOk());
    }
    send(SEARCH, BY_DNI, admin, Role.ADMIN).andExpect(status().isTooManyRequests());

    send(SEARCH, BY_DNI, ACCOUNTS.incrementAndGet(), Role.RECEPTIONIST).andExpect(status().isOk());
  }

  @Test
  void aRejectedRoleConsumesNothing() throws Exception {
    long account = ACCOUNTS.incrementAndGet();
    for (int i = 0; i < 4; i++) {
      send(SEARCH, BY_DNI, account, Role.DENTIST).andExpect(status().isForbidden());
    }

    for (int i = 0; i < 3; i++) {
      send(SEARCH, BY_DNI, account, Role.RECEPTIONIST).andExpect(status().isOk());
    }
  }

  @Test
  void registrationIsNotLimited() throws Exception {
    long desk = ACCOUNTS.incrementAndGet();
    for (int i = 0; i < 5; i++) {
      send("/reception/patients", "{}", desk, Role.RECEPTIONIST).andExpect(status().isBadRequest());
    }
    send(SEARCH, BY_DNI, desk, Role.RECEPTIONIST).andExpect(status().isOk());
  }

  private ResultActions send(String path, String body, long id, Role role) throws Exception {
    User user =
        User.builder()
            .id(id)
            .email("account" + id + "@limit.test")
            .password("{noop}unused")
            .role(role)
            .build();
    SecurityContext context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(
        UsernamePasswordAuthenticationToken.authenticated(user, null, user.getAuthorities()));
    return mockMvc.perform(
        post(path)
            .with(SecurityMockMvcRequestPostProcessors.securityContext(context))
            .contentType(MediaType.APPLICATION_JSON)
            .content(body));
  }
}
