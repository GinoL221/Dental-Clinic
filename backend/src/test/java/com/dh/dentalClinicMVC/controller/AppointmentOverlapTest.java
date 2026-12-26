package com.dh.dentalClinicMVC.controller;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.dto.AppointmentRequestDTO;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.support.WithMockAppUser;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@WithMockAppUser(role = Role.ADMIN)
@Transactional
class AppointmentOverlapTest {

  private static final String DENTIST_BUSY = "El odontólogo ya tiene un turno en esa fecha y hora";
  private static final String PATIENT_BUSY = "El paciente ya tiene un turno en ese horario";

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private JdbcTemplate jdbcTemplate;

  private final String date = NextWeekday.fromToday().toString();

  @Test
  void sameDentistIsBlockedForAnyOverlappingStart() throws Exception {
    long dentist = createDentist(41001);
    long first = createPatient(51001);
    long second = createPatient(51002);
    create(dentist, first, "10:15").andExpect(status().isCreated());

    for (String overlapping : new String[] {"09:46", "10:00", "10:30", "10:44"}) {
      create(dentist, second, overlapping)
          .andExpect(status().isConflict())
          .andExpect(jsonPath("$.message").value(DENTIST_BUSY));
    }
    create(dentist, second, "09:30").andExpect(status().isCreated());
    create(dentist, second, "11:00").andExpect(status().isCreated());
  }

  @Test
  void samePatientIsBlockedAcrossDentistsWithoutLeakingDetails() throws Exception {
    long dentist = createDentist(41011);
    long otherDentist = createDentist(41012);
    long patient = createPatient(51011);
    create(dentist, patient, "10:15").andExpect(status().isCreated());

    create(otherDentist, patient, "10:00")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value(PATIENT_BUSY));
    create(otherDentist, patient, "10:45").andExpect(status().isCreated());
  }

  @Test
  void editExcludesItsOwnRowButNotOtherRows() throws Exception {
    long dentist = createDentist(41021);
    long patient = createPatient(51021);
    long otherPatient = createPatient(51022);
    long moving = id(create(dentist, patient, "10:00"));
    create(dentist, otherPatient, "11:00").andExpect(status().isCreated());

    update(moving, dentist, patient, "10:15").andExpect(status().isOk());
    update(moving, dentist, patient, "10:45")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value(DENTIST_BUSY));
  }

  @Test
  void editCannotCreateAPatientOverlap() throws Exception {
    long dentist = createDentist(41031);
    long otherDentist = createDentist(41032);
    long patient = createPatient(51031);
    create(dentist, patient, "10:00").andExpect(status().isCreated());
    long moving = id(create(otherDentist, patient, "12:00"));

    update(moving, otherDentist, patient, "10:29")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value(PATIENT_BUSY));
  }

  @Test
  void cancellationReleasesTheWholeWindowAndCancelledEditsDoNotReserve() throws Exception {
    long dentist = createDentist(41041);
    long patient = createPatient(51041);
    long cancelled = id(create(dentist, patient, "10:15"));
    mockMvc
        .perform(
            patch("/appointments/{id}/status", cancelled)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("status", "CANCELLED"))))
        .andExpect(status().isOk());

    create(dentist, patient, "10:00").andExpect(status().isCreated());

    update(cancelled, dentist, patient, "10:15")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("CANCELLED"));
  }

  @Test
  void lastStartIsHalfPastFive() throws Exception {
    long dentist = createDentist(41051);
    long patient = createPatient(51051);

    create(dentist, patient, "17:31").andExpect(status().isBadRequest());
    create(dentist, patient, "17:30").andExpect(status().isCreated());
  }

  @Test
  void legacyRowsStayEditableButCannotCreateNewReservationsOutsideTheRules() throws Exception {
    long dentist = createDentist(41061);
    long otherDentist = createDentist(41062);
    long patient = createPatient(51061);
    long otherPatient = createPatient(51062);
    long late = insertLegacy(dentist, patient, "18:00");
    long overlapped = insertLegacy(dentist, patient, "10:00");
    insertLegacy(dentist, otherPatient, "10:15");

    update(late, dentist, patient, "18:00").andExpect(status().isOk());
    update(overlapped, dentist, patient, "10:00").andExpect(status().isOk());
    update(late, dentist, patient, "17:45").andExpect(status().isBadRequest());
    update(late, otherDentist, patient, "18:00").andExpect(status().isBadRequest());
  }

  private long insertLegacy(long dentist, long patient, String time) {
    jdbcTemplate.update(
        "INSERT INTO appointments (patient_id, dentist_id, date, time, description, status) "
            + "VALUES (?, ?, ?, ?, 'legacy', 'SCHEDULED')",
        patient,
        dentist,
        LocalDate.parse(date),
        LocalTime.parse(time));
    return jdbcTemplate.queryForObject("SELECT MAX(id) FROM appointments", Long.class);
  }

  private ResultActions create(long dentist, long patient, String time) throws Exception {
    return mockMvc.perform(
        post("/appointments")
            .with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content(body(dentist, patient, time)));
  }

  private ResultActions update(long id, long dentist, long patient, String time) throws Exception {
    return mockMvc.perform(
        put("/appointments/{id}", id)
            .with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content(body(dentist, patient, time)));
  }

  private String body(long dentist, long patient, String time) {
    return objectMapper.writeValueAsString(
        new AppointmentRequestDTO(dentist, patient, date, time, "overlap"));
  }

  private long id(ResultActions result) throws Exception {
    String json =
        result.andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
    return objectMapper.readTree(json).get("id").asLong();
  }

  private long createDentist(int number) throws Exception {
    return createPerson(
        "/dentists",
        Map.of(
            "firstName",
            "Dr",
            "lastName",
            "Overlap",
            "email",
            "dentist" + number + "@overlap.test",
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
            "Overlap",
            "email",
            "patient" + number + "@overlap.test",
            "cardIdentity",
            number,
            "admissionDate",
            LocalDate.now().toString()));
  }

  private long createPerson(String path, Map<String, Object> body) throws Exception {
    return id(
        mockMvc.perform(
            post(path)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body))));
  }
}
