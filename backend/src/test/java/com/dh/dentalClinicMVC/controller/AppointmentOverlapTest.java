package com.dh.dentalClinicMVC.controller;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasItems;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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

  private Long treatment;

  private final String date = NextWeekday.fromToday().toString();

  @Test
  void sameDentistIsBlockedForAnyOverlappingStart() throws Exception {
    long dentist = createDentist(41001);
    long first = createPatient(51001);
    long second = createPatient(51002);
    insertLegacy(dentist, first, "10:15");

    for (String overlapping : new String[] {"10:00", "10:30"}) {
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
    insertLegacy(dentist, patient, "10:15");

    create(otherDentist, patient, "10:00")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value(PATIENT_BUSY));
    create(otherDentist, patient, "11:00").andExpect(status().isCreated());
  }

  @Test
  void aStoredNinetyMinutesBlocksTheDentistUntilItEnds() throws Exception {
    long dentist = createDentist(41071);
    long patient = createPatient(51071);
    long other = createPatient(51072);
    insertStored(dentist, patient, "10:00", 90);
    String before = storedRows();

    create(dentist, other, "11:00")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value(DENTIST_BUSY));
    assertEquals(before, storedRows());

    create(dentist, other, "11:30").andExpect(status().isCreated());
    create(dentist, other, "09:30").andExpect(status().isCreated());
  }

  @Test
  void aStoredNinetyMinutesBlocksThePatientUntilItEnds() throws Exception {
    long dentist = createDentist(41081);
    long otherDentist = createDentist(41082);
    long patient = createPatient(51081);
    insertStored(dentist, patient, "10:00", 90);
    String before = storedRows();

    create(otherDentist, patient, "11:00")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value(PATIENT_BUSY));
    assertEquals(before, storedRows());

    create(otherDentist, patient, "11:30").andExpect(status().isCreated());
    create(otherDentist, patient, "09:30").andExpect(status().isCreated());
  }

  @Test
  void aStoredFortyFiveMinutesBlocksTheNextStartOnly() throws Exception {
    long dentist = createDentist(41091);
    long patient = createPatient(51091);
    long other = createPatient(51092);
    insertStored(dentist, patient, "10:00", 45);

    create(dentist, other, "10:30")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value(DENTIST_BUSY));
    create(dentist, other, "11:00").andExpect(status().isCreated());
  }

  @Test
  void availabilityOmitsEveryStartInsideAStoredDuration() throws Exception {
    long dentist = createDentist(41101);
    long patient = createPatient(51101);
    long other = createPatient(51102);
    insertStored(dentist, patient, "10:00", 90);

    mockMvc
        .perform(
            get("/appointments/availability")
                .param("dentistId", String.valueOf(dentist))
                .param("patientId", String.valueOf(other))
                .param("treatmentId", String.valueOf(treatment))
                .param("date", date))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$", hasItems("09:30", "11:30")))
        .andExpect(jsonPath("$", not(hasItem("10:00"))))
        .andExpect(jsonPath("$", not(hasItem("10:30"))))
        .andExpect(jsonPath("$", not(hasItem("11:00"))));
  }

  @Test
  void movingALongAppointmentKeepsItsDurationAndItsOwnClosingLimit() throws Exception {
    long dentist = createDentist(41111);
    long patient = createPatient(51111);
    long moving = insertStored(dentist, patient, "10:00", 90);
    long ninety =
        BookingTreatmentFixture.createWithDuration(jdbcTemplate, "Long move", 90, dentist);
    String before = storedRows();

    updateWithTreatment(moving, dentist, patient, "17:00", ninety)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("La hora debe estar entre 08:00 y 16:30"));
    assertEquals(before, storedRows());

    updateWithTreatment(moving, dentist, patient, "16:30", ninety).andExpect(status().isOk());
    assertEquals(90, storedDuration(moving));
  }

  @Test
  void editingOnlyTheReasonKeepsTheStoredDuration() throws Exception {
    long dentist = createDentist(41121);
    long patient = createPatient(51121);
    long edited = insertStored(dentist, patient, "10:00", 90);

    mockMvc
        .perform(
            put("/appointments/{id}", edited)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        new AppointmentRequestDTO(dentist, patient, date, "10:00", "new reason"))))
        .andExpect(status().isOk());

    assertEquals(90, storedDuration(edited));
  }

  @Test
  void editExcludesItsOwnRowButNotOtherRows() throws Exception {
    long dentist = createDentist(41021);
    long patient = createPatient(51021);
    long otherPatient = createPatient(51022);
    long moving = insertLegacy(dentist, patient, "10:15");
    insertLegacy(dentist, otherPatient, "11:15");

    updateWithTreatment(moving, dentist, patient, "10:30", treatment).andExpect(status().isOk());
    update(moving, dentist, patient, "11:00")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value(DENTIST_BUSY));
  }

  @Test
  void editCannotCreateAPatientOverlap() throws Exception {
    long dentist = createDentist(41031);
    long otherDentist = createDentist(41032);
    long patient = createPatient(51031);
    insertLegacy(dentist, patient, "10:15");
    long moving = id(create(otherDentist, patient, "12:00"));

    update(moving, otherDentist, patient, "10:30")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value(PATIENT_BUSY));
  }

  @Test
  void cancellationReleasesTheWholeWindow() throws Exception {
    long dentist = createDentist(41041);
    long patient = createPatient(51041);
    long cancelled = insertLegacy(dentist, patient, "10:15");
    mockMvc
        .perform(
            patch("/appointments/{id}/status", cancelled)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("status", "CANCELLED"))))
        .andExpect(status().isOk());

    create(dentist, patient, "10:00").andExpect(status().isCreated());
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

  private long insertStored(long dentist, long patient, String time, int durationMinutes) {
    long id = insertLegacy(dentist, patient, time);
    jdbcTemplate.update(
        "UPDATE appointments SET duration_minutes = ? WHERE id = ?", durationMinutes, id);
    return id;
  }

  private int storedDuration(long id) {
    return jdbcTemplate.queryForObject(
        "SELECT duration_minutes FROM appointments WHERE id = ?", Integer.class, id);
  }

  private String storedRows() {
    return jdbcTemplate.queryForList("SELECT * FROM appointments ORDER BY id").toString();
  }

  private ResultActions create(long dentist, long patient, String time) throws Exception {
    return mockMvc.perform(
        post("/appointments")
            .with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content(bodyWithTreatment(dentist, patient, time, treatment)));
  }

  private ResultActions update(long id, long dentist, long patient, String time) throws Exception {
    return mockMvc.perform(
        put("/appointments/{id}", id)
            .with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content(body(dentist, patient, time)));
  }

  private ResultActions updateWithTreatment(
      long id, long dentist, long patient, String time, long selectedTreatment) throws Exception {
    return mockMvc.perform(
        put("/appointments/{id}", id)
            .with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content(bodyWithTreatment(dentist, patient, time, selectedTreatment)));
  }

  private String bodyWithTreatment(
      long dentist, long patient, String time, long selectedTreatment) {
    AppointmentRequestDTO request =
        new AppointmentRequestDTO(dentist, patient, date, time, "overlap");
    request.setTreatmentId(selectedTreatment);
    return objectMapper.writeValueAsString(request);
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
    long id =
        createPerson(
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
    if (treatment == null) {
      treatment = BookingTreatmentFixture.create(jdbcTemplate, "Overlap booking", id);
    } else {
      BookingTreatmentFixture.enable(jdbcTemplate, treatment, id);
    }
    return id;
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
            "phone",
            "11 1234-5678",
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
