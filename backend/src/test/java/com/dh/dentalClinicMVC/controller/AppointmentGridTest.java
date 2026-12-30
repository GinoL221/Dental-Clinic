package com.dh.dentalClinicMVC.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.dto.AppointmentRequestDTO;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.support.WithMockAppUser;
import jakarta.persistence.EntityManager;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.TemporalAdjusters;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/** Which starts a reservation may take, and what a stored appointment still lets staff edit. */
@SpringBootTest
@AutoConfigureMockMvc
@WithMockAppUser(role = Role.ADMIN)
@Transactional
class AppointmentGridTest {

  private static final String OFF_GRID =
      "Los turnos empiezan en punto o y media, por ejemplo 10:00 o 10:30";
  private static final String FINISHED = "Un turno completado o cancelado no se puede modificar";
  private static final String IN_PROGRESS =
      "El turno está en curso: solo se puede modificar el motivo";

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private JdbcTemplate jdbcTemplate;
  @Autowired private EntityManager entityManager;

  private final LocalDate weekday = NextWeekday.fromToday();
  private final LocalDate past = weekday.minusDays(28);
  private final LocalDate saturday = weekday.with(TemporalAdjusters.next(DayOfWeek.SATURDAY));

  private long dentist;
  private long otherDentist;
  private long patient;
  private long otherPatient;

  @BeforeEach
  void createPeople() throws Exception {
    dentist = createDentist(43001);
    otherDentist = createDentist(43002);
    patient = createPatient(53001);
    otherPatient = createPatient(53002);
  }

  @ParameterizedTest
  @ValueSource(strings = {"08:01", "10:07", "10:15", "10:29", "17:29"})
  void createRejectsOffGridStarts(String time) throws Exception {
    mockMvc
        .perform(
            post("/appointments")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body(dentist, patient, weekday, time)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value(OFF_GRID));

    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM appointments WHERE dentist_id = ?", Integer.class, dentist))
        .isZero();
  }

  @Test
  void editCannotMoveAnAppointmentOffTheGrid() throws Exception {
    long id = insert(weekday, "10:00", "SCHEDULED");

    edit(id, dentist, patient, weekday, "10:15")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value(OFF_GRID));

    assertUnchanged(id, weekday, "10:00");
  }

  @Test
  void legacyOffGridStartKeepsItsTimeOnlyWhileTheReservationIsTheSame() throws Exception {
    long id = insert(weekday, "10:15", "SCHEDULED");

    edit(id, otherDentist, patient, weekday, "10:15")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value(OFF_GRID));
    edit(id, dentist, otherPatient, weekday, "10:15")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value(OFF_GRID));
    assertUnchanged(id, weekday, "10:15");

    edit(id, dentist, patient, weekday, "10:15")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.time").value("10:15"))
        .andExpect(jsonPath("$.description").value("edited"));
    edit(id, otherDentist, patient, weekday, "10:30").andExpect(status().isOk());
  }

  @Test
  void pastAndWeekendAppointmentsAllowOnlyAReasonEdit() throws Exception {
    for (LocalDate date : new LocalDate[] {past, saturday}) {
      long id = insert(date, "10:00", "SCHEDULED");

      edit(id, dentist, patient, date, "11:00").andExpect(status().isBadRequest());
      edit(id, otherDentist, patient, date, "10:00").andExpect(status().isBadRequest());
      edit(id, dentist, otherPatient, date, "10:00").andExpect(status().isBadRequest());
      assertUnchanged(id, date, "10:00");

      edit(id, dentist, patient, date, "10:00")
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.date").value(date.toString()))
          .andExpect(jsonPath("$.description").value("edited"));
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"COMPLETED", "CANCELLED"})
  void finishedAppointmentsRejectEveryEdit(String finished) throws Exception {
    long id = insert(weekday, "10:00", finished);

    edit(id, dentist, patient, weekday, "10:00")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value(FINISHED));
    edit(id, dentist, patient, weekday, "11:00")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value(FINISHED));

    assertUnchanged(id, weekday, "10:00");
  }

  @Test
  void appointmentInProgressAllowsOnlyAReasonEditAndCanStillFinish() throws Exception {
    long id = insert(weekday, "10:00", "IN_PROGRESS");

    edit(id, dentist, patient, weekday, "11:00")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value(IN_PROGRESS));
    edit(id, dentist, patient, weekday.plusDays(7), "10:00").andExpect(status().isConflict());
    edit(id, otherDentist, patient, weekday, "10:00").andExpect(status().isConflict());
    edit(id, dentist, otherPatient, weekday, "10:00").andExpect(status().isConflict());
    assertUnchanged(id, weekday, "10:00");

    edit(id, dentist, patient, weekday, "10:00")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("IN_PROGRESS"))
        .andExpect(jsonPath("$.description").value("edited"));
    mockMvc
        .perform(
            patch("/appointments/{id}/status", id)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("status", "COMPLETED"))))
        .andExpect(status().isOk());
  }

  private long insert(LocalDate date, String time, String status) {
    jdbcTemplate.update(
        "INSERT INTO appointments (patient_id, dentist_id, date, time, description, status) "
            + "VALUES (?, ?, ?, ?, 'original', ?)",
        patient,
        dentist,
        date,
        LocalTime.parse(time),
        status);
    return jdbcTemplate.queryForObject("SELECT MAX(id) FROM appointments", Long.class);
  }

  private void assertUnchanged(long id, LocalDate date, String time) {
    // JDBC only sees flushed state, and a wrongly mutated entity would still be pending.
    entityManager.flush();
    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM appointments WHERE id = ? AND patient_id = ?"
                    + " AND dentist_id = ? AND date = ? AND time = ?"
                    + " AND description = 'original'",
                Integer.class,
                id,
                patient,
                dentist,
                date,
                LocalTime.parse(time)))
        .isEqualTo(1);
  }

  private ResultActions edit(long id, long dentistId, long patientId, LocalDate date, String time)
      throws Exception {
    return mockMvc.perform(
        put("/appointments/{id}", id)
            .with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content(body(dentistId, patientId, date, time)));
  }

  private String body(long dentistId, long patientId, LocalDate date, String time) {
    return objectMapper.writeValueAsString(
        new AppointmentRequestDTO(dentistId, patientId, date.toString(), time, "edited"));
  }

  private long createDentist(int number) throws Exception {
    return createPerson(
        "/dentists",
        Map.of(
            "firstName",
            "Dr",
            "lastName",
            "Grid",
            "email",
            "dentist" + number + "@grid.test",
            "registrationNumber",
            number));
  }

  private long createPatient(int number) throws Exception {
    return createPerson(
        "/patients",
        Map.of(
            "firstName",
            "Patient",
            "lastName",
            "Grid",
            "email",
            "patient" + number + "@grid.test",
            "phone",
            "11 1234-5678",
            "cardIdentity",
            number,
            "admissionDate",
            LocalDate.now().toString()));
  }

  private long createPerson(String path, Map<String, Object> person) throws Exception {
    String json =
        mockMvc
            .perform(
                post(path)
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(person)))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return objectMapper.readTree(json).get("id").asLong();
  }
}
