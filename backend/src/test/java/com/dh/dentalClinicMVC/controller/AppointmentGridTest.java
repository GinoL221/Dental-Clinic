package com.dh.dentalClinicMVC.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.dto.AppointmentDTO;
import com.dh.dentalClinicMVC.dto.AppointmentRequestDTO;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.Treatment;
import com.dh.dentalClinicMVC.service.IAppointmentService;
import com.dh.dentalClinicMVC.support.AppUserAuthentication;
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
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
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
      "Los turnos empiezan cada 15 minutos, por ejemplo 10:00 o 10:15";
  private static final String FINISHED = "Un turno completado o cancelado no se puede modificar";
  private static final String IN_PROGRESS =
      "El turno está en curso: solo se puede modificar el motivo";

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private JdbcTemplate jdbcTemplate;
  @Autowired private EntityManager entityManager;
  @Autowired private IAppointmentService appointmentService;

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

  @Test
  void creatingWithoutTreatmentIsRejectedWithoutPersistingAnAppointment() throws Exception {
    mockMvc
        .perform(
            post("/appointments")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body(dentist, patient, weekday, "10:00")))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("Elegí una prestación para reservar el turno."));

    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM appointments WHERE dentist_id = ?", Integer.class, dentist))
        .isZero();
  }

  @Test
  void bookingSnapshotsTreatmentAndDurationAndRejectsOverlaps() throws Exception {
    long treatment = treatment("Control", true, true, 60);
    book(treatment, null, "10:00")
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.treatmentId").value(treatment))
        .andExpect(jsonPath("$.treatmentName").value("Control"))
        .andExpect(jsonPath("$.durationMinutes").value(60));
    book(treatment, 60, "10:30")
        .andExpect(status().isConflict())
        .andExpect(
            jsonPath("$.message").value("El odontólogo ya tiene un turno en esa fecha y hora"));
    book(treatment, null, "11:00").andExpect(status().isCreated());
    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM appointments WHERE dentist_id = ?", Integer.class, dentist))
        .isEqualTo(2);
  }

  @Test
  void bookingRejectsUnavailableChoicesAndMissingDuration() throws Exception {
    long inactive = treatment("Inactive", true, false, 30);
    long indication = treatment("Indication", false, true, 30);
    long multiple = treatment("Multiple", false, true, 30, 60);
    long unassigned = treatment("Unassigned", true, true, 30);
    jdbcTemplate.update("DELETE FROM dentist_treatment WHERE treatment_id = ?", unassigned);
    book(inactive, null, "10:00")
        .andExpect(status().isConflict())
        .andExpect(
            jsonPath("$.message").value("La prestación está desactivada. Elegí otra prestación."));
    book(indication, null, "10:00")
        .andExpect(status().isConflict())
        .andExpect(
            jsonPath("$.message")
                .value("Esta prestación necesita una indicación. Consultá con un odontólogo."));
    book(unassigned, null, "10:00")
        .andExpect(status().isConflict())
        .andExpect(
            jsonPath("$.message")
                .value(
                    "El odontólogo no está habilitado para esta prestación. Elegí otro odontólogo o prestación."));
    // Only the dentist may book an indicated treatment, and must say how long it takes.
    bookAs(multiple, null, "10:00", "dentist43001@grid.test", Role.DENTIST)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("Elegí una duración para la prestación."));
    book(999999L, null, "10:00")
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.message").value("Prestación no encontrada con id: 999999"));
    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM appointments WHERE dentist_id = ?", Integer.class, dentist))
        .isZero();
  }

  @Test
  void dentistCanChooseIndicatedDurationWhilePatientCannot() throws Exception {
    long treatment = treatment("Complex", false, true, 30, 60);
    bookAs(treatment, null, "10:00", "dentist43001@grid.test", Role.DENTIST)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("Elegí una duración para la prestación."));
    bookAs(treatment, 45, "10:00", "dentist43001@grid.test", Role.DENTIST)
        .andExpect(status().isBadRequest())
        .andExpect(
            jsonPath("$.message")
                .value("La duración elegida no está disponible para esta prestación."));
    bookAs(treatment, 60, "10:00", "patient53001@grid.test", Role.PATIENT)
        .andExpect(status().isConflict())
        .andExpect(
            jsonPath("$.message")
                .value("Esta prestación necesita una indicación. Consultá con un odontólogo."));
    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM appointments WHERE dentist_id = ?", Integer.class, dentist))
        .isZero();
    bookAs(treatment, 60, "10:00", "dentist43001@grid.test", Role.DENTIST)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.durationMinutes").value(60));
  }

  @Test
  void bookingRefreshesPreviouslyLoadedTreatmentAfterLock() throws Exception {
    long id = treatment("Stale", true, true, 30);
    Treatment loaded = entityManager.find(Treatment.class, id);
    assertThat(loaded.isActive()).isTrue();
    jdbcTemplate.update("UPDATE treatments SET active = false WHERE id = ?", id);
    book(id, null, "10:00")
        .andExpect(status().isConflict())
        .andExpect(
            jsonPath("$.message").value("La prestación está desactivada. Elegí otra prestación."));
    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM appointments WHERE dentist_id = ?", Integer.class, dentist))
        .isZero();
  }

  @Test
  void patientCanBookDirectTreatment() throws Exception {
    long id = treatment("Direct", true, true, 45);
    bookAs(id, null, "10:00", "patient53001@grid.test", Role.PATIENT)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.treatmentId").value(id))
        .andExpect(jsonPath("$.durationMinutes").value(45));
  }

  @Test
  void longTreatmentMustFinishByClosingAndSnapshotSurvivesRename() throws Exception {
    long treatment = treatment("Long", true, true, 90);
    book(treatment, null, "17:00")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("La hora debe estar entre 08:00 y 16:30"));
    book(treatment, null, "16:30").andExpect(status().isCreated());
    jdbcTemplate.update(
        "UPDATE treatments SET name = 'Renamed', active = false WHERE id = ?", treatment);
    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT treatment_name FROM appointments WHERE dentist_id = ?",
                String.class,
                dentist))
        .isEqualTo("Long");
    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT duration_minutes FROM appointments WHERE dentist_id = ?",
                Integer.class,
                dentist))
        .isEqualTo(90);
  }

  private ResultActions bookAs(
      long treatment, Integer duration, String time, String email, Role role) throws Exception {
    return mockMvc.perform(
        booking(treatment, duration, time)
            .with(authentication(AppUserAuthentication.of(email, role))));
  }

  private ResultActions book(long treatment, Integer duration, String time) throws Exception {
    return mockMvc.perform(booking(treatment, duration, time));
  }

  private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder booking(
      long treatment, Integer duration, String time) throws Exception {
    Map<String, Object> request = new java.util.HashMap<>();
    request.put("dentistId", dentist);
    request.put("patientId", patient);
    request.put("date", weekday.toString());
    request.put("time", time);
    request.put("treatmentId", treatment);
    if (duration != null) request.put("durationMinutes", duration);
    return post("/appointments")
        .with(csrf())
        .contentType(MediaType.APPLICATION_JSON)
        .content(objectMapper.writeValueAsString(request));
  }

  private long treatment(String name, boolean direct, boolean active, int... durations) {
    jdbcTemplate.update("INSERT INTO specialties (name) VALUES (?)", name);
    Long specialty = jdbcTemplate.queryForObject("SELECT MAX(id) FROM specialties", Long.class);
    jdbcTemplate.update(
        "INSERT INTO treatments (name, specialty_id, direct_booking, active) VALUES (?, ?, ?, ?)",
        name,
        specialty,
        direct,
        active);
    Long id = jdbcTemplate.queryForObject("SELECT MAX(id) FROM treatments", Long.class);
    for (int duration : durations)
      jdbcTemplate.update(
          "INSERT INTO treatment_durations (treatment_id, minutes) VALUES (?, ?)", id, duration);
    BookingTreatmentFixture.enable(jdbcTemplate, id, dentist);
    return id;
  }

  @Test
  void availabilityRequiresChoiceAndOffersNinetyMinuteIntervals() throws Exception {
    long id = treatment("Ninety", true, true, 90);
    mockMvc
        .perform(
            get("/appointments/availability")
                .param("dentistId", String.valueOf(dentist))
                .param("date", weekday.toString()))
        .andExpect(status().isBadRequest());
    String json =
        mockMvc
            .perform(
                get("/appointments/availability")
                    .param("dentistId", String.valueOf(dentist))
                    .param("date", weekday.toString())
                    .param("treatmentId", String.valueOf(id)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    var starts = objectMapper.readValue(json, String[].class);
    assertThat(starts).hasSize(35).startsWith("08:00", "08:15").endsWith("16:30");
  }

  @Test
  void availabilityUsesNinetyMinuteGapAndPatientConflicts() throws Exception {
    long treatment = treatment("Ninety", true, true, 90);
    for (String time : new String[] {"09:00", "11:00"}) {
      jdbcTemplate.update(
          "INSERT INTO appointments (patient_id, dentist_id, date, time, status) VALUES (?, ?, ?, ?, 'SCHEDULED')",
          otherPatient,
          dentist,
          weekday,
          LocalTime.parse(time));
    }
    jdbcTemplate.update(
        "INSERT INTO appointments (patient_id, dentist_id, date, time, status) VALUES (?, ?, ?, ?, 'SCHEDULED')",
        patient,
        otherDentist,
        weekday,
        LocalTime.parse("14:00"));
    String body =
        mockMvc
            .perform(
                get("/appointments/availability")
                    .param("dentistId", String.valueOf(dentist))
                    .param("patientId", String.valueOf(patient))
                    .param("date", weekday.toString())
                    .param("treatmentId", String.valueOf(treatment)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(objectMapper.readValue(body, String[].class))
        .containsExactly(
            "09:30", "11:30", "11:45", "12:00", "12:15", "12:30", "14:30", "14:45", "15:00",
            "15:15", "15:30", "15:45", "16:00", "16:15", "16:30");
  }

  @Test
  void availabilityExclusionRequiresOwnershipAndCannotBeUsedByPatients() throws Exception {
    long id = insert(weekday, "10:00", "SCHEDULED");
    var request =
        get("/appointments/availability")
            .param("dentistId", String.valueOf(dentist))
            .param("date", weekday.toString())
            .param("appointmentId", String.valueOf(id));
    mockMvc
        .perform(
            request.with(
                authentication(AppUserAuthentication.of("dentist43002@grid.test", Role.DENTIST))))
        .andExpect(status().isForbidden());
    mockMvc
        .perform(
            get("/appointments/availability")
                .param("dentistId", String.valueOf(dentist))
                .param("date", weekday.toString())
                .param("appointmentId", String.valueOf(id))
                .with(
                    authentication(
                        AppUserAuthentication.of("patient53001@grid.test", Role.PATIENT))))
        .andExpect(status().isForbidden());
  }

  @Test
  void availabilityKeepsSnapshotOrAcceptsReplacementAndEnforcesReassignment() throws Exception {
    long id = insertWithTreatment("10:00");
    long old =
        jdbcTemplate.queryForObject(
            "SELECT treatment_id FROM appointments WHERE id = ?", Long.class, id);
    jdbcTemplate.update("UPDATE appointments SET duration_minutes = 60 WHERE id = ?", id);
    jdbcTemplate.update("UPDATE treatments SET active = false WHERE id = ?", old);
    jdbcTemplate.update("DELETE FROM treatment_durations WHERE treatment_id = ?", old);
    long replacement = treatment("Replacement booking", true, true, 90);
    var base =
        get("/appointments/availability")
            .param("dentistId", String.valueOf(dentist))
            .param("date", weekday.toString())
            .param("appointmentId", String.valueOf(id));
    String kept =
        mockMvc
            .perform(base.param("treatmentId", String.valueOf(old)).param("durationMinutes", "60"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(objectMapper.readValue(kept, String[].class))
        .hasSize(37)
        .contains("10:00")
        .endsWith("17:00");
    String changed =
        mockMvc
            .perform(
                get("/appointments/availability")
                    .param("dentistId", String.valueOf(dentist))
                    .param("date", weekday.toString())
                    .param("appointmentId", String.valueOf(id))
                    .param("treatmentId", String.valueOf(replacement)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(objectMapper.readValue(changed, String[].class))
        .hasSize(35)
        .contains("10:00")
        .endsWith("16:30");
    mockMvc
        .perform(
            get("/appointments/availability")
                .param("dentistId", String.valueOf(otherDentist))
                .param("date", weekday.toString())
                .param("appointmentId", String.valueOf(id))
                .param("treatmentId", String.valueOf(replacement)))
        .andExpect(status().isConflict());
    mockMvc
        .perform(
            get("/appointments/availability")
                .param("dentistId", String.valueOf(dentist))
                .param("date", weekday.toString())
                .param("appointmentId", "999999")
                .param("treatmentId", "999999"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.message").value("No se encontró el turno con id: 999999"));
  }

  @Test
  void bookableHasOnlyPublicTreatmentFieldsAndIsRoleScoped() throws Exception {
    long id = treatment("Direct", true, true, 30);
    long specialty =
        jdbcTemplate.queryForObject(
            "SELECT specialty_id FROM treatments WHERE id = ?", Long.class, id);
    treatment("Inactive", true, false, 30);
    String expected =
        "[{\"id\":"
            + id
            + ",\"name\":\"Direct\",\"specialty\":{\"id\":"
            + specialty
            + ",\"name\":\"Direct\"},\"durations\":[30],\"dentists\":[{\"id\":"
            + dentist
            + ",\"firstName\":\"Dr\",\"lastName\":\"Grid\"}]}]";
    for (Role role : new Role[] {Role.ADMIN, Role.PATIENT, Role.DENTIST}) {
      String email = role == Role.DENTIST ? "dentist43001@grid.test" : "patient53001@grid.test";
      mockMvc
          .perform(
              get("/treatments/bookable")
                  .with(authentication(AppUserAuthentication.of(email, role))))
          .andExpect(status().isOk())
          .andExpect(
              org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                  .json(expected, org.springframework.test.json.JsonCompareMode.STRICT));
    }
    mockMvc
        .perform(
            get("/treatments/bookable")
                .with(
                    authentication(
                        AppUserAuthentication.of("reception@grid.test", Role.RECEPTIONIST))))
        .andExpect(status().isForbidden());
    mockMvc
        .perform(
            get("/treatments")
                .with(
                    authentication(
                        AppUserAuthentication.of("patient53001@grid.test", Role.PATIENT))))
        .andExpect(status().isForbidden());
  }

  @Test
  void indicatedBookableIsOnlyVisibleToItsEnabledDentist() throws Exception {
    long indicated = treatment("Indicated", false, true, 30, 60);
    long specialty =
        jdbcTemplate.queryForObject(
            "SELECT specialty_id FROM treatments WHERE id = ?", Long.class, indicated);
    String expected =
        "[{\"id\":"
            + indicated
            + ",\"name\":\"Indicated\",\"specialty\":{\"id\":"
            + specialty
            + ",\"name\":\"Indicated\"},\"durations\":[30,60],\"dentists\":[{\"id\":"
            + dentist
            + ",\"firstName\":\"Dr\",\"lastName\":\"Grid\"}]}]";
    mockMvc
        .perform(
            get("/treatments/bookable")
                .with(
                    authentication(
                        AppUserAuthentication.of("dentist43001@grid.test", Role.DENTIST))))
        .andExpect(status().isOk())
        .andExpect(
            org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                .json(expected, org.springframework.test.json.JsonCompareMode.STRICT));
    for (var principal :
        new Object[][] {
          {"patient53001@grid.test", Role.PATIENT},
          {"admin@grid.test", Role.ADMIN},
          {"dentist43002@grid.test", Role.DENTIST}
        }) {
      mockMvc
          .perform(
              get("/treatments/bookable")
                  .with(
                      authentication(
                          AppUserAuthentication.of((String) principal[0], (Role) principal[1]))))
          .andExpect(status().isOk())
          .andExpect(
              org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                  .json("[]"));
    }
    mockMvc
        .perform(
            get("/appointments/availability")
                .param("dentistId", String.valueOf(dentist))
                .param("date", weekday.toString())
                .param("treatmentId", String.valueOf(indicated))
                .with(
                    authentication(
                        AppUserAuthentication.of("dentist43001@grid.test", Role.DENTIST))))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("Elegí una duración para la prestación."));
    mockMvc
        .perform(
            get("/appointments/availability")
                .param("dentistId", String.valueOf(dentist))
                .param("date", weekday.toString())
                .param("treatmentId", String.valueOf(indicated))
                .param("durationMinutes", "45")
                .with(
                    authentication(
                        AppUserAuthentication.of("dentist43001@grid.test", Role.DENTIST))))
        .andExpect(status().isBadRequest())
        .andExpect(
            jsonPath("$.message")
                .value("La duración elegida no está disponible para esta prestación."));
  }

  @Test
  void quarterHourStartsAreAcceptedAndOtherMinutesHaveExactError() throws Exception {
    long id = treatment("Grid", true, true, 30);
    book(id, null, "10:15").andExpect(status().isCreated());
    book(id, null, "11:45").andExpect(status().isCreated());
    book(id, null, "12:10")
        .andExpect(status().isBadRequest())
        .andExpect(
            jsonPath("$.message")
                .value("Los turnos empiezan cada 15 minutos, por ejemplo 10:00 o 10:15"));
  }

  @ParameterizedTest
  @CsvSource({"30,17:30,17:45", "45,17:15,17:30", "60,17:00,17:15", "90,16:30,16:45"})
  void eachDurationMustEndByClosing(int duration, String last, String tooLate) throws Exception {
    long treatment = treatment("Closing", true, true, duration);
    book(treatment, null, tooLate)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("La hora debe estar entre 08:00 y " + last));
    book(treatment, null, last).andExpect(status().isCreated());
  }

  @Test
  void legacyAppointmentAllowsReasonButRequiresTreatmentToMove() throws Exception {
    long id = insert(weekday, "10:00", "SCHEDULED");
    edit(id, dentist, patient, weekday, "11:00")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("Elegí una prestación para modificar el turno."));
    assertUnchanged(id, weekday, "10:00");
    edit(id, dentist, patient, weekday, "10:00").andExpect(status().isOk());
  }

  @Test
  void movingPreservesSnapshotAndReassignmentRequiresEnabledDentist() throws Exception {
    long treatment = treatment("Original", true, true, 60);
    String response =
        book(treatment, null, "10:00")
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    long id = objectMapper.readTree(response).get("id").asLong();
    jdbcTemplate.update(
        "UPDATE treatments SET name = 'Changed', active = false WHERE id = ?", treatment);
    jdbcTemplate.update("DELETE FROM treatment_durations WHERE treatment_id = ?", treatment);
    edit(id, dentist, patient, weekday, "11:15")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.treatmentName").value("Original"))
        .andExpect(jsonPath("$.durationMinutes").value(60));
    edit(id, otherDentist, patient, weekday, "12:30")
        .andExpect(status().isConflict())
        .andExpect(
            jsonPath("$.message")
                .value(
                    "El odontólogo no está habilitado para esta prestación. Elegí otro odontólogo o prestación."));
    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT dentist_id FROM appointments WHERE id = ?", Long.class, id))
        .isEqualTo(dentist);
  }

  @Test
  void unchangedChoiceKeepsSnapshotAndUnknownChoiceDoesNotMutate() throws Exception {
    long id = insertWithTreatment("10:00");
    long treatment =
        jdbcTemplate.queryForObject(
            "SELECT treatment_id FROM appointments WHERE id = ?", Long.class, id);
    jdbcTemplate.update(
        "UPDATE treatments SET active = false, name = 'Renamed' WHERE id = ?", treatment);
    editChoice(id, dentist, patient, "10:00", 999999L, 30).andExpect(status().isNotFound());
    assertUnchanged(id, weekday, "10:00");
    editChoice(id, dentist, patient, "10:15", treatment, 30)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.treatmentName").value("Existing"))
        .andExpect(jsonPath("$.durationMinutes").value(30));
    editChoice(id, otherDentist, patient, "11:00", treatment, null)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.dentistId").value(otherDentist))
        .andExpect(jsonPath("$.treatmentName").value("Existing"));
  }

  @Test
  void changingTreatmentTakesNewSnapshotAndChecksClosing() throws Exception {
    long id = insertWithTreatment("10:00");
    long replacement = treatment("Replacement", true, true, 45);
    editChoice(id, dentist, patient, "17:30", replacement, null)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("La hora debe estar entre 08:00 y 17:15"));
    assertUnchanged(id, weekday, "10:00");
    editChoice(id, dentist, patient, "17:15", replacement, null)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.treatmentId").value(replacement))
        .andExpect(jsonPath("$.treatmentName").value("Replacement"))
        .andExpect(jsonPath("$.durationMinutes").value(45));
  }

  @Test
  void changingOnlyPatientStillChecksTheirConflicts() throws Exception {
    long id = insertWithTreatment("10:00");
    jdbcTemplate.update(
        "INSERT INTO appointments (patient_id, dentist_id, date, time, description, status) VALUES (?, ?, ?, ?, 'busy', 'SCHEDULED')",
        otherPatient,
        otherDentist,
        weekday,
        LocalTime.parse("10:15"));
    edit(id, dentist, otherPatient, weekday, "10:00")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value("El paciente ya tiene un turno en ese horario"));
    assertUnchanged(id, weekday, "10:00");
  }

  @Test
  void changingDurationIsANewChoiceAndInProgressRejectsIt() throws Exception {
    long treatment = treatment("Complex edit", false, true, 30, 60);
    long id = insert(weekday, "10:00", "SCHEDULED");
    jdbcTemplate.update(
        "UPDATE appointments SET treatment_id = ?, treatment_name = 'Complex edit' WHERE id = ?",
        treatment,
        id);
    AppointmentRequestDTO request =
        new AppointmentRequestDTO(dentist, patient, weekday.toString(), "10:00", "edited");
    request.setTreatmentId(treatment);
    request.setDurationMinutes(60);
    mockMvc
        .perform(
            put("/appointments/{id}", id)
                .with(csrf())
                .with(
                    authentication(
                        AppUserAuthentication.of("dentist43001@grid.test", Role.DENTIST)))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.durationMinutes").value(60));
    entityManager.flush();
    jdbcTemplate.update("UPDATE appointments SET status = 'IN_PROGRESS' WHERE id = ?", id);
    entityManager.clear();
    request.setDurationMinutes(30);
    mockMvc
        .perform(
            put("/appointments/{id}", id)
                .with(csrf())
                .with(
                    authentication(
                        AppUserAuthentication.of("dentist43001@grid.test", Role.DENTIST)))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value(IN_PROGRESS));
    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT duration_minutes FROM appointments WHERE id = ?", Integer.class, id))
        .isEqualTo(60);
  }

  private ResultActions editChoice(
      long id, long dentistId, long patientId, String time, long treatmentId, Integer duration)
      throws Exception {
    AppointmentRequestDTO request =
        new AppointmentRequestDTO(dentistId, patientId, weekday.toString(), time, "edited");
    request.setTreatmentId(treatmentId);
    request.setDurationMinutes(duration);
    return mockMvc.perform(
        put("/appointments/{id}", id)
            .with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content(objectMapper.writeValueAsString(request)));
  }

  @ParameterizedTest
  @ValueSource(strings = {"08:01", "10:07", "10:10", "10:29", "17:29"})
  void createRejectsOffGridStarts(String time) throws Exception {
    long treatment = treatment("Grid", true, true, 30);
    book(treatment, null, time)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value(OFF_GRID));

    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM appointments WHERE dentist_id = ?", Integer.class, dentist))
        .isZero();
  }

  @Test
  void editCannotMoveAnAppointmentOffTheGrid() throws Exception {
    long id = insertWithTreatment("10:00");

    edit(id, dentist, patient, weekday, "10:10")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value(OFF_GRID));

    assertUnchanged(id, weekday, "10:00");
  }

  @Test
  void legacyOffGridStartKeepsItsTimeOnlyWhileTheReservationIsTheSame() throws Exception {
    long id = insertWithTreatment("10:10");

    edit(id, otherDentist, patient, weekday, "10:10")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value(OFF_GRID));
    edit(id, dentist, otherPatient, weekday, "10:10")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value(OFF_GRID));
    assertUnchanged(id, weekday, "10:10");

    edit(id, dentist, patient, weekday, "10:10")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.time").value("10:10"))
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

  @Test
  void dashboardSummarisesTreatmentAndDurationOfUpcomingAndRunningAppointments() throws Exception {
    long running = insertWithTreatment("10:00");
    jdbcTemplate.update(
        "UPDATE appointments SET duration_minutes = 45, status = 'IN_PROGRESS' WHERE id = ?",
        running);
    insert(weekday, "11:00", "SCHEDULED");

    // A dentist filter keeps the request out of the snapshot cache.
    mockMvc
        .perform(get("/dashboard/snapshot").param("dentistId", String.valueOf(dentist)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.upcomingAppointments[0].treatmentName").value("Existing"))
        .andExpect(jsonPath("$.upcomingAppointments[0].durationMinutes").value(45))
        .andExpect(jsonPath("$.upcomingAppointments[1].treatmentName").value((Object) null))
        .andExpect(jsonPath("$.upcomingAppointments[1].durationMinutes").value(30))
        .andExpect(jsonPath("$.inProgressByDentist[0].treatmentName").value("Existing"))
        .andExpect(jsonPath("$.inProgressByDentist[0].durationMinutes").value(45));
  }

  @Test
  void updateRejectsAStatusDifferentFromTheStoredOneInsteadOfIgnoringIt() {
    long id = insert(weekday, "10:00", "SCHEDULED");
    AppointmentDTO change =
        AppointmentDTO.builder()
            .id(id)
            .dentistId(dentist)
            .patientId(patient)
            .date(weekday.toString())
            .time("10:00")
            .description("edited")
            .status("COMPLETED")
            .build();

    assertThatThrownBy(() -> appointmentService.update(change))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessage("El estado del turno se cambia con la acción de cambio de estado.");
    assertUnchanged(id, weekday, "10:00");

    change.setStatus("SCHEDULED");
    // The requests of the setup cleared the security context that the service reads.
    SecurityContextHolder.getContext()
        .setAuthentication(AppUserAuthentication.of("admin@grid.test", Role.ADMIN));
    assertThatCode(() -> appointmentService.update(change)).doesNotThrowAnyException();
  }

  private long insertWithTreatment(String time) {
    long treatment = treatment("Existing", true, true, 30);
    BookingTreatmentFixture.enable(jdbcTemplate, treatment, otherDentist);
    long id = insert(weekday, time, "SCHEDULED");
    jdbcTemplate.update(
        "UPDATE appointments SET treatment_id = ?, treatment_name = 'Existing' WHERE id = ?",
        treatment,
        id);
    return id;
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
