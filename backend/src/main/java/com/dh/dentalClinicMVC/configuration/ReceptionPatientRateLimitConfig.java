package com.dh.dentalClinicMVC.configuration;

import com.dh.dentalClinicMVC.security.ReceptionPatientRateLimitInterceptor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import tools.jackson.databind.ObjectMapper;

/** Registration is deliberately left out: only the two paths that reveal whether a DNI exists. */
@Configuration
public class ReceptionPatientRateLimitConfig implements WebMvcConfigurer {

  private final ObjectMapper objectMapper;
  private final boolean enabled;
  private final int maxRequests;
  private final long windowSeconds;

  public ReceptionPatientRateLimitConfig(
      ObjectMapper objectMapper,
      @Value("${app.rate-limit.reception-patients.enabled:true}") boolean enabled,
      @Value("${app.rate-limit.reception-patients.max-requests:100}") int maxRequests,
      @Value("${app.rate-limit.reception-patients.window-seconds:3600}") long windowSeconds) {
    this.objectMapper = objectMapper;
    this.enabled = enabled;
    this.maxRequests = maxRequests;
    this.windowSeconds = windowSeconds;
  }

  @Override
  public void addInterceptors(InterceptorRegistry registry) {
    if (enabled) {
      registry
          .addInterceptor(
              new ReceptionPatientRateLimitInterceptor(objectMapper, maxRequests, windowSeconds))
          .addPathPatterns("/reception/patients/search", "/reception/patients/identify");
    }
  }
}
