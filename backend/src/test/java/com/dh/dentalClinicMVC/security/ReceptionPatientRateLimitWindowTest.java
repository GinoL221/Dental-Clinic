package com.dh.dentalClinicMVC.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.User;
import java.time.Clock;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import tools.jackson.databind.json.JsonMapper;

class ReceptionPatientRateLimitWindowTest {

  private final Clock clock = mock(Clock.class);
  private final ReceptionPatientRateLimitInterceptor interceptor =
      new ReceptionPatientRateLimitInterceptor(JsonMapper.builder().build(), 1, 3600, clock);

  @AfterEach
  void clearContext() {
    SecurityContextHolder.clearContext();
  }

  @Test
  void retryAfterCountsDownAndANewWindowStartsWithAFreshQuota() throws Exception {
    User user = User.builder().id(1L).email("desk@window.test").role(Role.RECEPTIONIST).build();
    SecurityContextHolder.getContext()
        .setAuthentication(
            UsernamePasswordAuthenticationToken.authenticated(user, null, user.getAuthorities()));

    assertThat(attemptAt(0).getStatus()).isEqualTo(200);
    assertThat(attemptAt(600_500).getHeader("Retry-After")).isEqualTo("3000");
    assertThat(attemptAt(3_599_999).getStatus()).isEqualTo(429);
    assertThat(attemptAt(3_600_000).getStatus()).isEqualTo(200);
  }

  private MockHttpServletResponse attemptAt(long millis) throws Exception {
    when(clock.millis()).thenReturn(millis);
    MockHttpServletResponse response = new MockHttpServletResponse();
    interceptor.preHandle(
        new MockHttpServletRequest("POST", "/reception/patients/search"), response, new Object());
    return response;
  }
}
