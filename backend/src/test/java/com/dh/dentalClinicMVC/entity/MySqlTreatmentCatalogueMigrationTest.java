package com.dh.dentalClinicMVC.entity;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;

/**
 * Upgrades a MySQL 8.4 database that already holds V8 data to V9, on its own disposable container
 * so the rows exist before the migration runs.
 */
@Testcontainers(disabledWithoutDocker = true)
class MySqlTreatmentCatalogueMigrationTest {

  @Container private static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4");

  @Test
  void v9AddsAnEmptyConstrainedCatalogueAndKeepsExistingData() throws SQLException {
    flyway("8").migrate();
    try (Connection connection =
            DriverManager.getConnection(
                MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
        Statement statement = connection.createStatement()) {
      statement.executeUpdate(
          "INSERT INTO users (id, user_type, email, role, must_change_password)"
              + " VALUES (1, 'Dentist', 'old-dentist@test.local', 'DENTIST', false),"
              + " (2, 'Patient', 'old-patient@test.local', 'PATIENT', false)");
      statement.executeUpdate("INSERT INTO dentists (id, registration_number) VALUES (1, 1001)");
      statement.executeUpdate(
          "INSERT INTO patients (id, card_identity, admission_date)"
              + " VALUES (2, 30111222, '2025-01-01')");
      statement.executeUpdate(
          "INSERT INTO specialties (id, name) VALUES (1, 'Ortodoncia'), (2, 'Cirugía')");
      statement.executeUpdate(
          "INSERT INTO dentist_specialty (dentist_id, specialty_id) VALUES (1, 1)");
      statement.executeUpdate(
          "INSERT INTO appointments (patient_id, dentist_id, date, time, status, duration_minutes)"
              + " VALUES (2, 1, '2025-03-03', '09:00:00', 'SCHEDULED', 45)");
      List<String> queries =
          List.of(
              "SELECT * FROM users ORDER BY id",
              "SELECT * FROM specialties ORDER BY id",
              "SELECT * FROM dentist_specialty",
              "SELECT * FROM appointments");
      List<List<String>> before = new ArrayList<>();
      for (String query : queries) {
        before.add(rows(statement, query));
      }

      flyway("9").migrate();

      for (int i = 0; i < queries.size(); i++) {
        assertEquals(before.get(i), rows(statement, queries.get(i)));
      }
      statement.executeUpdate(
          "INSERT INTO treatments (id, name, specialty_id, direct_booking)"
              + " VALUES (1, 'Control', 1, false), (2, 'Control', 2, true)");
      assertEquals(List.of("1", "1"), rows(statement, "SELECT active FROM treatments"));
      statement.executeUpdate(
          "INSERT INTO treatment_durations (treatment_id, minutes)"
              + " VALUES (1, 30), (1, 45), (1, 60), (1, 90)");
      statement.executeUpdate(
          "INSERT INTO dentist_treatment (dentist_id, treatment_id) VALUES (1, 1)");

      // Same name in the specialty, whatever its case.
      assertRejected(
          statement,
          1062,
          "INSERT INTO treatments (name, specialty_id, direct_booking) VALUES ('CONTROL', 1, false)");
      assertRejected(
          statement,
          1406,
          "INSERT INTO treatments (name, specialty_id, direct_booking) VALUES ('"
              + "a".repeat(101)
              + "', 1, false)");
      assertRejected(
          statement,
          3819,
          "INSERT INTO treatment_durations (treatment_id, minutes) VALUES (2, 15)");
      assertRejected(
          statement,
          1062,
          "INSERT INTO treatment_durations (treatment_id, minutes) VALUES (1, 30)");
      assertRejected(
          statement,
          1062,
          "INSERT INTO dentist_treatment (dentist_id, treatment_id) VALUES (1, 1)");
      assertRejected(
          statement,
          1452,
          "INSERT INTO treatments (name, specialty_id, direct_booking) VALUES ('X', 99, false)");
      assertRejected(
          statement,
          1452,
          "INSERT INTO treatment_durations (treatment_id, minutes) VALUES (99, 30)");
      assertRejected(
          statement,
          1452,
          "INSERT INTO dentist_treatment (dentist_id, treatment_id) VALUES (2, 1)");
      assertRejected(
          statement,
          1452,
          "INSERT INTO dentist_treatment (dentist_id, treatment_id) VALUES (1, 99)");
      assertRejected(statement, 1451, "DELETE FROM specialties WHERE id = 2");
      assertRejected(statement, 1451, "DELETE FROM treatments WHERE id = 1");
    }
  }

  private static void assertRejected(Statement statement, int errorCode, String sql) {
    SQLException failure = assertThrows(SQLException.class, () -> statement.executeUpdate(sql));
    assertEquals(errorCode, failure.getErrorCode(), failure.getMessage());
  }

  private static Flyway flyway(String target) {
    return Flyway.configure()
        .dataSource(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword())
        .locations("classpath:db/migration")
        .target(target)
        .load();
  }

  private static List<String> rows(Statement statement, String sql) throws SQLException {
    List<String> rows = new ArrayList<>();
    try (ResultSet result = statement.executeQuery(sql)) {
      int columns = result.getMetaData().getColumnCount();
      while (result.next()) {
        List<String> values = new ArrayList<>();
        for (int column = 1; column <= columns; column++) {
          values.add(String.valueOf(result.getString(column)));
        }
        rows.add(String.join("|", values));
      }
    }
    return rows;
  }
}
