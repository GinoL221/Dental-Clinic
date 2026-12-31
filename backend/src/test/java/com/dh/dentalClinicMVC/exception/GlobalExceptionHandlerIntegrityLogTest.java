package com.dh.dentalClinicMVC.exception;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.SQLException;
import org.hibernate.exception.ConstraintViolationException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.ServletWebRequest;

@ExtendWith(OutputCaptureExtension.class)
class GlobalExceptionHandlerIntegrityLogTest {

  @Test
  void theLogNamesConstraintSqlStateAndVendorCodeButNotTheRejectedValue(CapturedOutput output) {
    String databaseMessage = "Duplicate entry 'rejected@log.test' for key 'users.uk_user_email'";
    SQLException sql = new SQLException(databaseMessage, "23000", 1062);
    DataIntegrityViolationException exception =
        new DataIntegrityViolationException(
            databaseMessage,
            new ConstraintViolationException(databaseMessage, sql, "users.uk_user_email"));

    new GlobalExceptionHandler()
        .handleDataIntegrityViolation(
            exception, new ServletWebRequest(new MockHttpServletRequest("POST", "/api/patients")));

    assertThat(output.getAll())
        .contains("users.uk_user_email", "SQL state 23000", "vendor code 1062")
        .doesNotContain("rejected@log.test");
  }

  @Test
  void aRejectedValueThatQuotesACatalogueConstraintDoesNotChangeTheAnswer() {
    for (String quoted : new String[] {"uk_treatment_specialty_name", "fk_treatment_specialty"}) {
      String databaseMessage =
          "Duplicate entry '" + quoted + "@log.test' for key 'users.uk_user_email'";
      ResponseEntity<ErrorResponse> response =
          new GlobalExceptionHandler()
              .handleDataIntegrityViolation(
                  new DataIntegrityViolationException(
                      databaseMessage,
                      new ConstraintViolationException(
                          databaseMessage,
                          new SQLException(databaseMessage, "23000", 1062),
                          "users.uk_user_email")),
                  new ServletWebRequest(new MockHttpServletRequest("POST", "/api/patients")));

      assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
      assertThat(response.getBody()).isNotNull();
      assertThat(response.getBody().getError()).isEqualTo("Recurso duplicado");
      assertThat(response.getBody().getMessage()).isEqualTo("El email ya está registrado");
    }
  }
}
