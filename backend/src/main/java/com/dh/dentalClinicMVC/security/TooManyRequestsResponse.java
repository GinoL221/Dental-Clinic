package com.dh.dentalClinicMVC.security;

import com.dh.dentalClinicMVC.exception.ErrorResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import tools.jackson.databind.ObjectMapper;

/** The 429 envelope shared by the limiters. */
final class TooManyRequestsResponse {

  private TooManyRequestsResponse() {}

  static void write(
      ObjectMapper objectMapper,
      HttpServletRequest request,
      HttpServletResponse response,
      long retryAfterSeconds)
      throws IOException {
    ErrorResponse error =
        ErrorResponse.builder()
            .error("Demasiadas solicitudes")
            .message(
                "Demasiados intentos en poco tiempo. Esperá unos segundos e intentá nuevamente.")
            .path(request.getRequestURI())
            .status(HttpStatus.TOO_MANY_REQUESTS.value())
            .timestamp(LocalDateTime.now())
            .build();

    response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
    response.setHeader("Retry-After", String.valueOf(retryAfterSeconds));
    response.setCharacterEncoding(StandardCharsets.UTF_8.name());
    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
    objectMapper.writeValue(response.getWriter(), error);
  }
}
