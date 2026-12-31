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
 * Upgrades a MySQL 8.4 database that already holds V5 rows to V6, on its own disposable container
 * so the rows exist before the migration runs.
 */
@Testcontainers(disabledWithoutDocker = true)
class MySqlReceptionistRoleMigrationTest {

  @Container private static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.4");

  @Test
  void v6UpgradesExistingRowsAndGuardsEveryRoleAndUserTypePair() throws SQLException {
    flyway("5").migrate();
    try (Connection connection =
            DriverManager.getConnection(
                MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
        Statement statement = connection.createStatement()) {
      insert(statement, "User", "ADMIN", "old-admin");
      insert(statement, "Dentist", "DENTIST", "old-dentist");
      insert(statement, "Patient", "PATIENT", "old-patient");
      assertThrows(SQLException.class, () -> insert(statement, "User", "RECEPTIONIST", "too-soon"));
      statement.executeUpdate("UPDATE users SET token_version = 7, must_change_password = true");
      List<String> before = rows(statement, "SELECT * FROM users ORDER BY id");

      flyway("6").migrate();

      assertEquals(before, rows(statement, "SELECT * FROM users ORDER BY id"));
      assertEquals(
          List.of("enum('ADMIN','DENTIST','PATIENT','RECEPTIONIST')|NO|null"),
          rows(
              statement,
              "SELECT column_type, is_nullable, column_default FROM information_schema.columns"
                  + " WHERE table_schema = DATABASE() AND table_name = 'users'"
                  + " AND column_name = 'role'"));
      assertEquals(
          List.of("chk_user_role_matches_user_type"),
          rows(
              statement,
              "SELECT constraint_name FROM information_schema.table_constraints"
                  + " WHERE table_schema = DATABASE() AND table_name = 'users'"
                  + " AND constraint_type = 'CHECK'"));

      insert(statement, "User", "ADMIN", "new-admin");
      insert(statement, "User", "RECEPTIONIST", "new-receptionist");
      insert(statement, "Dentist", "DENTIST", "new-dentist");
      insert(statement, "Patient", "PATIENT", "new-patient");
      String[][] mismatched = {
        {"User", "DENTIST"},
        {"User", "PATIENT"},
        {"Dentist", "ADMIN"},
        {"Dentist", "PATIENT"},
        {"Dentist", "RECEPTIONIST"},
        {"Patient", "ADMIN"},
        {"Patient", "DENTIST"},
        {"Patient", "RECEPTIONIST"}
      };
      for (String[] pair : mismatched) {
        assertThrows(
            SQLException.class,
            () -> insert(statement, pair[0], pair[1], pair[0] + "-" + pair[1]),
            pair[0] + "/" + pair[1] + " must be rejected");
      }
    }
  }

  private static Flyway flyway(String target) {
    return Flyway.configure()
        .dataSource(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword())
        .locations("classpath:db/migration")
        .target(target)
        .load();
  }

  private static void insert(Statement statement, String userType, String role, String name)
      throws SQLException {
    statement.executeUpdate(
        "INSERT INTO users (user_type, email, role, must_change_password) VALUES ('"
            + userType
            + "', '"
            + name
            + "@test.local', '"
            + role
            + "', false)");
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
