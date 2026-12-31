package com.dh.dentalClinicMVC.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.util.Set;
import lombok.NonNull;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpMethod;
import org.springframework.http.server.PathContainer;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.ServletRequestPathUtils;
import tools.jackson.databind.ObjectMapper;

/**
 * Fixed-window per-client-IP and per-endpoint rate limiter for authentication endpoints ({@code
 * POST /auth/login}, {@code POST /auth/register}, {@code POST /auth/register/demo}, {@code POST
 * /auth/change-password}, and {@code GET/HEAD /auth/check-email}) backed by Caffeine.
 *
 * <p>Buckets are keyed by {@code clientKey + ":" + bucketScope}, where {@code POST /auth/login} and
 * {@code POST /auth/register} share the {@code "auth"} scope, {@code POST /auth/change-password}
 * uses {@code "change-password"}, and {@code GET/HEAD /auth/check-email} uses {@code
 * "check-email"}. When {@code app.rate-limit.bff-shared-secret} is configured (non-blank), requests
 * presenting a matching {@code X-BFF-Auth} header (constant-time comparison) and a validated {@code
 * X-Client-IP} header are keyed by {@code "bff:<clientIp>"}; otherwise keying falls back
 * fail-closed to {@code request.getRemoteAddr()}.
 *
 * <p>Intentionally instantiated inside {@code SecurityConfiguration} (not registered as a servlet
 * {@code @Bean}) so it executes exactly once per request inside {@code SecurityFilterChain}.
 */
public class AuthRateLimitFilter extends OncePerRequestFilter {

  private static final Logger log = LoggerFactory.getLogger(AuthRateLimitFilter.class);
  private static final String CHANGE_PASSWORD_PATH = "/auth/change-password";
  private static final Set<String> PROTECTED_POST_PATHS =
      Set.of("/auth/login", "/auth/register", "/auth/register/demo", CHANGE_PASSWORD_PATH);
  private static final String PROTECTED_GET_PATH = "/auth/check-email";
  private static final String BFF_AUTH_HEADER = "X-BFF-Auth";
  private static final String BFF_CLIENT_IP_HEADER = "X-Client-IP";
  private static final int MAX_CLIENT_IP_LENGTH = 64;

  private final ObjectMapper objectMapper;
  private final boolean enabled;
  private final byte[] trustedBffSecret;
  private final FixedWindowLimiter limiter;

  public AuthRateLimitFilter(
      ObjectMapper objectMapper, boolean enabled, int maxRequests, long windowSeconds) {
    this(objectMapper, enabled, maxRequests, windowSeconds, "", Clock.systemUTC());
  }

  public AuthRateLimitFilter(
      ObjectMapper objectMapper,
      boolean enabled,
      int maxRequests,
      long windowSeconds,
      @Nullable String bffSharedSecret) {
    this(objectMapper, enabled, maxRequests, windowSeconds, bffSharedSecret, Clock.systemUTC());
  }

  AuthRateLimitFilter(
      ObjectMapper objectMapper,
      boolean enabled,
      int maxRequests,
      long windowSeconds,
      Clock clock) {
    this(objectMapper, enabled, maxRequests, windowSeconds, "", clock);
  }

  AuthRateLimitFilter(
      ObjectMapper objectMapper,
      boolean enabled,
      int maxRequests,
      long windowSeconds,
      @Nullable String bffSharedSecret,
      Clock clock) {
    this.objectMapper = objectMapper;
    this.enabled = enabled;
    String normalizedSecret = bffSharedSecret == null ? "" : bffSharedSecret.trim();
    this.trustedBffSecret =
        normalizedSecret.isEmpty()
            ? new byte[0]
            : normalizedSecret.getBytes(StandardCharsets.UTF_8);
    this.limiter = new FixedWindowLimiter(maxRequests, windowSeconds, clock);
  }

  @Override
  protected boolean shouldNotFilter(@NonNull HttpServletRequest request) {
    if (!enabled) {
      return true;
    }
    String path = resolvePathWithoutContext(request);
    if (HttpMethod.POST.matches(request.getMethod())) {
      return !PROTECTED_POST_PATHS.contains(path);
    }
    if (HttpMethod.GET.matches(request.getMethod())
        || HttpMethod.HEAD.matches(request.getMethod())) {
      return !PROTECTED_GET_PATH.equals(path);
    }
    return true;
  }

  @Override
  protected void doFilterInternal(
      @NonNull HttpServletRequest request,
      @NonNull HttpServletResponse response,
      @NonNull FilterChain filterChain)
      throws ServletException, IOException {

    String clientKey = resolveClientKey(request);
    String path = resolvePathWithoutContext(request);
    String bucketKey = clientKey + ":" + resolveBucketScope(path);
    FixedWindowLimiter.Attempt attempt = limiter.tryAcquire(bucketKey);

    if (attempt.rejected()) {
      log.warn(
          "Auth rate limit exceeded for path={} client={} count={}",
          path,
          clientKey,
          attempt.count());
      TooManyRequestsResponse.write(objectMapper, request, response, attempt.retryAfterSeconds());
      return;
    }

    filterChain.doFilter(request, response);
  }

  private static String resolveBucketScope(String path) {
    if (PROTECTED_GET_PATH.equals(path)) {
      return "check-email";
    }
    if (CHANGE_PASSWORD_PATH.equals(path)) {
      return "change-password";
    }
    return "auth";
  }

  private String resolveClientKey(HttpServletRequest request) {
    if (trustedBffSecret.length > 0) {
      String bffAuth = request.getHeader(BFF_AUTH_HEADER);
      String forwardedIp = request.getHeader(BFF_CLIENT_IP_HEADER);
      if (bffAuth != null
          && !bffAuth.isBlank()
          && MessageDigest.isEqual(
              bffAuth.trim().getBytes(StandardCharsets.UTF_8), trustedBffSecret)
          && forwardedIp != null) {
        String trimmedIp = forwardedIp.trim();
        if (isSafeClientIpToken(trimmedIp)) {
          return "bff:" + trimmedIp;
        }
      }
    }
    String remoteAddr = request.getRemoteAddr();
    return (remoteAddr != null && !remoteAddr.isBlank()) ? remoteAddr : "unknown";
  }

  private static boolean isSafeClientIpToken(String value) {
    if (value.isEmpty() || value.length() > MAX_CLIENT_IP_LENGTH) {
      return false;
    }
    for (int i = 0; i < value.length(); i++) {
      char ch = value.charAt(i);
      boolean valid =
          (ch >= '0' && ch <= '9')
              || (ch >= 'a' && ch <= 'f')
              || (ch >= 'A' && ch <= 'F')
              || ch == '.'
              || ch == ':'
              || ch == '%'
              || ch == '-';
      if (!valid) {
        return false;
      }
    }
    return true;
  }

  private static String resolvePathWithoutContext(HttpServletRequest request) {
    try {
      PathContainer pathWithinApp = ServletRequestPathUtils.parse(request).pathWithinApplication();
      StringBuilder decoded = new StringBuilder();
      for (PathContainer.Element element : pathWithinApp.elements()) {
        if (element instanceof PathContainer.PathSegment segment) {
          decoded.append('/').append(segment.valueToMatch());
        }
      }
      return decoded.isEmpty() ? "/" : decoded.toString();
    } catch (IllegalArgumentException ex) {
      String uri = request.getRequestURI();
      String contextPath = request.getContextPath();
      if (contextPath != null && !contextPath.isEmpty() && uri.startsWith(contextPath)) {
        return uri.substring(contextPath.length());
      }
      return uri;
    }
  }
}
