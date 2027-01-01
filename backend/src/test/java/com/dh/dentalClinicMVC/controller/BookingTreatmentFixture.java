package com.dh.dentalClinicMVC.controller;

import org.springframework.jdbc.core.JdbcTemplate;

/** Creates an active, direct-booking treatment for test dentists. */
final class BookingTreatmentFixture {
  private BookingTreatmentFixture() {}

  static long create(JdbcTemplate jdbc, String name, long... dentists) {
    return createWithDuration(jdbc, name, 30, dentists);
  }

  static long createWithDuration(JdbcTemplate jdbc, String name, int duration, long... dentists) {
    jdbc.update("INSERT INTO specialties (name) VALUES (?)", name);
    Long specialty = jdbc.queryForObject("SELECT MAX(id) FROM specialties", Long.class);
    jdbc.update(
        "INSERT INTO treatments (name, specialty_id, direct_booking, active) VALUES (?, ?, true, true)",
        name,
        specialty);
    Long treatment = jdbc.queryForObject("SELECT MAX(id) FROM treatments", Long.class);
    jdbc.update(
        "INSERT INTO treatment_durations (treatment_id, minutes) VALUES (?, ?)",
        treatment,
        duration);
    for (long dentist : dentists) {
      enable(jdbc, treatment, dentist);
    }
    return treatment;
  }

  static void enable(JdbcTemplate jdbc, long treatment, long dentist) {
    jdbc.update(
        "INSERT INTO dentist_specialty (dentist_id, specialty_id) "
            + "SELECT ?, specialty_id FROM treatments WHERE id = ? "
            + "AND NOT EXISTS (SELECT 1 FROM dentist_specialty ds "
            + "WHERE ds.dentist_id = ? AND ds.specialty_id = treatments.specialty_id)",
        dentist,
        treatment,
        dentist);
    jdbc.update(
        "INSERT INTO dentist_treatment (dentist_id, treatment_id) VALUES (?, ?)",
        dentist,
        treatment);
  }
}
