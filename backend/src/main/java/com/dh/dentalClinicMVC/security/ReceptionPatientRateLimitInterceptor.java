package com.dh.dentalClinicMVC.security;

import com.dh.dentalClinicMVC.entity.User;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Clock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpMethod;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.servlet.HandlerInterceptor;
import tools.jackson.databind.ObjectMapper;

/**
 * Attempt limit per authenticated account on reception patient search and identification. It runs
 * after the security chain, so a rejected role consumes nothing, and before the body is read, so
 * every attempt counts whatever its result. It slows down rebuilding a masked DNI by guessing; it
 * does not make it impossible.
 */
public class ReceptionPatientRateLimitInterceptor implements HandlerInterceptor {

  private static final Logger log =
      LoggerFactory.getLogger(ReceptionPatientRateLimitInterceptor.class);

  private final ObjectMapper objectMapper;
  private final FixedWindowLimiter limiter;

  public ReceptionPatientRateLimitInterceptor(
      ObjectMapper objectMapper, int maxRequests, long windowSeconds) {
    this(objectMapper, maxRequests, windowSeconds, Clock.systemUTC());
  }

  ReceptionPatientRateLimitInterceptor(
      ObjectMapper objectMapper, int maxRequests, long windowSeconds, Clock clock) {
    this.objectMapper = objectMapper;
    this.limiter = new FixedWindowLimiter(maxRequests, windowSeconds, clock);
  }

  @Override
  public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler)
      throws IOException {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (!HttpMethod.POST.matches(request.getMethod()) || authentication == null) {
      return true;
    }
    // The account id, never the email, so that the log carries no personal data.
    String account =
        authentication.getPrincipal() instanceof User user
            ? String.valueOf(user.getId())
            : authentication.getName();
    FixedWindowLimiter.Attempt attempt = limiter.tryAcquire(account);
    if (!attempt.rejected()) {
      return true;
    }
    log.warn(
        "Reception patient attempt limit exceeded for account={} count={}",
        account,
        attempt.count());
    TooManyRequestsResponse.write(objectMapper, request, response, attempt.retryAfterSeconds());
    return false;
  }
}
