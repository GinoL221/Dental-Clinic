package com.dh.dentalClinicMVC.entity;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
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
 * Upgrades a MySQL 8.4 database that already holds V7 appointments to V8, on its own disposable
 * container so the rows exist before the migration runs.
 */
@Testcontainers(disabledWithoutDocker = true)
class MySqlAppointmentDurationMigrationTest {

  @Container private static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4");

  @Test
  void v8GivesExistingAppointmentsThirtyMinutesAndAllowsOnlyTheFourDurations() throws SQLException {
    flyway("7").migrate();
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
          "INSERT INTO appointments (patient_id, dentist_id, date, time, description, status)"
              + " VALUES (2, 1, '2025-03-03', '09:00:00', 'done', 'COMPLETED'),"
              + " (2, 1, '2025-03-03', '10:15:00', 'off grid', 'SCHEDULED'),"
              + " (2, 1, '2025-03-03', '11:00:00', 'called in', 'IN_PROGRESS'),"
              + " (2, 1, '2025-03-03', '12:00:00', NULL, 'CANCELLED')");
      String columns =
          "SELECT id, patient_id, dentist_id, date, time, description, status, active_slot"
              + " FROM appointments ORDER BY id";
      List<String> before = rows(statement, columns);

      flyway("8").migrate();

      assertEquals(before, rows(statement, columns));
      assertEquals(
          List.of("30", "30", "30", "30"),
          rows(statement, "SELECT duration_minutes FROM appointments"));
      assertEquals(
          List.of("int|NO|30"),
          rows(
              statement,
              "SELECT column_type, is_nullable, column_default FROM information_schema.columns"
                  + " WHERE table_schema = DATABASE() AND table_name = 'appointments'"
                  + " AND column_name = 'duration_minutes'"));

      statement.executeUpdate(
          "INSERT INTO appointments (patient_id, dentist_id, date, time, status)"
              + " VALUES (2, 1, '2025-03-04', '09:00:00', 'SCHEDULED')");
      assertEquals(
          List.of("30"),
          rows(statement, "SELECT duration_minutes FROM appointments WHERE date = '2025-03-04'"));

      for (int allowed : new int[] {45, 60, 90, 30}) {
        assertDoesNotThrow(() -> statement.executeUpdate(setDuration(allowed)));
      }
      for (int rejected : new int[] {0, -30, 15, 31, 75, 120}) {
        SQLException failure =
            assertThrows(SQLException.class, () -> statement.executeUpdate(setDuration(rejected)));
        assertEquals(3819, failure.getErrorCode(), "CHECK violation: " + failure.getMessage());
      }
      assertThrows(
          SQLException.class,
          () -> statement.executeUpdate("UPDATE appointments SET duration_minutes = NULL"));

      flyway("9").migrate();
      List<String> beforeV10 =
          rows(
              statement,
              "SELECT id, patient_id, dentist_id, date, time, duration_minutes, description, status FROM appointments ORDER BY id");
      flyway("10").migrate();
      assertEquals(
          beforeV10,
          rows(
              statement,
              "SELECT id, patient_id, dentist_id, date, time, duration_minutes, description, status FROM appointments ORDER BY id"));
      assertEquals(
          5,
          rows(
                  statement,
                  "SELECT id FROM appointments WHERE treatment_id IS NULL AND treatment_name IS NULL")
              .size());
      statement.executeUpdate(
          "INSERT INTO appointments (patient_id, dentist_id, date, time, status) VALUES (2, 1, '2025-03-05', '10:00:00', 'SCHEDULED')");
      assertEquals(
          List.of("30|null|null"),
          rows(
              statement,
              "SELECT duration_minutes, treatment_id, treatment_name FROM appointments WHERE date = '2025-03-05'"));
      SQLException fk =
          assertThrows(
              SQLException.class,
              () ->
                  statement.executeUpdate(
                      "UPDATE appointments SET treatment_id = 999999 WHERE date = '2025-03-05'"));
      assertEquals(1452, fk.getErrorCode());
      statement.executeUpdate("INSERT INTO specialties (id, name) VALUES (1, 'Migration')");
      statement.executeUpdate(
          "INSERT INTO treatments (id, name, specialty_id, direct_booking, active) VALUES (1, 'Control', 1, true, true)");
      statement.executeUpdate(
          "UPDATE appointments SET treatment_id = 1, treatment_name = 'Control', duration_minutes = 45 WHERE date = '2025-03-05'");
      assertEquals(
          List.of("1|Control|45"),
          rows(
              statement,
              "SELECT treatment_id, treatment_name, duration_minutes FROM appointments WHERE date = '2025-03-05'"));
      assertThrows(
          SQLException.class, () -> statement.executeUpdate("DELETE FROM treatments WHERE id = 1"));

      String wholeAppointments = "SELECT * FROM appointments ORDER BY id";
      List<String> beforeV11 = rows(statement, wholeAppointments);
      flyway("11").migrate();
      assertEquals(beforeV11, rows(statement, wholeAppointments));
      // Earlier appointments get no invented history.
      assertEquals(List.of("0"), rows(statement, "SELECT COUNT(*) FROM appointment_events"));
    }
  }

  private static String setDuration(int minutes) {
    return "UPDATE appointments SET duration_minutes = " + minutes + " WHERE time = '10:15:00'";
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
