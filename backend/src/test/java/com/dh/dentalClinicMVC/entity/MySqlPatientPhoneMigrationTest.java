package com.dh.dentalClinicMVC.entity;

import static org.junit.jupiter.api.Assertions.assertEquals;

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
 * Upgrades a MySQL 8.4 database that already holds V6 patients to V7, on its own disposable
 * container so the rows exist before the migration runs.
 */
@Testcontainers(disabledWithoutDocker = true)
class MySqlPatientPhoneMigrationTest {

  @Container private static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4");

  @Test
  void v7KeepsExistingPatientsAndLeavesTheirPhoneNull() throws SQLException {
    flyway("6").migrate();
    try (Connection connection =
            DriverManager.getConnection(
                MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
        Statement statement = connection.createStatement()) {
      statement.executeUpdate(
          "INSERT INTO users (id, user_type, email, role, must_change_password)"
              + " VALUES (1, 'Patient', 'old-patient@test.local', 'PATIENT', false)");
      statement.executeUpdate(
          "INSERT INTO patients (id, card_identity, admission_date)"
              + " VALUES (1, 30111222, '2025-01-01')");
      String columns = "SELECT id, card_identity, admission_date, address_id FROM patients";
      List<String> before = rows(statement, columns);

      flyway("7").migrate();

      assertEquals(before, rows(statement, columns));
      assertEquals(
          List.of("varchar(30)|YES|null"),
          rows(
              statement,
              "SELECT column_type, is_nullable, column_default FROM information_schema.columns"
                  + " WHERE table_schema = DATABASE() AND table_name = 'patients'"
                  + " AND column_name = 'phone'"));
      assertEquals(List.of("null"), rows(statement, "SELECT phone FROM patients"));
    }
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
