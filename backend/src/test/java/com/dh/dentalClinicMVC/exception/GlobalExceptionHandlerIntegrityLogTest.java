package com.dh.dentalClinicMVC.exception;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.SQLException;
import org.hibernate.exception.ConstraintViolationException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.dao.DataIntegrityViolationException;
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
}
