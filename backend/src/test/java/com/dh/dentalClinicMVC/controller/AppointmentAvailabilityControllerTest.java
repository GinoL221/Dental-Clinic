package com.dh.dentalClinicMVC.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.dto.AppointmentRequestDTO;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.support.AppUserAuthentication;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class AppointmentAvailabilityControllerTest {

  private static final String ME = "patient52001@availability.test";

  private static final List<String> FULL_DAY =
      java.util.stream.IntStream.rangeClosed(0, 38)
          .mapToObj(n -> LocalTime.of(8, 0).plusMinutes(15L * n).toString())
          .toList();

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private JdbcTemplate jdbcTemplate;

  private final String date = NextWeekday.fromToday().toString();

  private long dentist;
  private long otherDentist;
  private long me;
  private long otherPatient;
  private long treatment;

  @BeforeEach
  void createPeople() throws Exception {
    dentist = createDentist(42001);
    otherDentist = createDentist(42002);
    me = createPatient(52001);
    otherPatient = createPatient(52002);
    jdbcTemplate.update("INSERT INTO specialties (name) VALUES ('Availability')");
    Long specialty = jdbcTemplate.queryForObject("SELECT MAX(id) FROM specialties", Long.class);
    jdbcTemplate.update(
        "INSERT INTO treatments (name, specialty_id, direct_booking, active) VALUES ('Availability', ?, true, true)",
        specialty);
    treatment = jdbcTemplate.queryForObject("SELECT MAX(id) FROM treatments", Long.class);
    jdbcTemplate.update(
        "INSERT INTO treatment_durations (treatment_id, minutes) VALUES (?, 30)", treatment);
    jdbcTemplate.update(
        "INSERT INTO dentist_treatment (dentist_id, treatment_id) VALUES (?, ?), (?, ?)",
        dentist,
        treatment,
        otherDentist,
        treatment);
  }

  @Test
  void aFreeDayOffersEveryQuarterHourStartInOrder() throws Exception {
    assertStarts(dentist, date, FULL_DAY);
  }

  @Test
  void offGridDentistAppointmentBlocksBothNeighbouringStarts() throws Exception {
    insertLegacy(dentist, otherPatient, "10:15");

    assertStarts(dentist, date, without("10:15"));
    assertStarts(otherDentist, date, FULL_DAY);
  }

  @Test
  void ownAppointmentsWithAnotherDentistAlsoBlock() throws Exception {
    book(otherDentist, me, "08:00");
    book(dentist, otherPatient, "17:30");

    assertStarts(dentist, date, without("08:00", "17:30"));
  }

  @Test
  void aClientSuppliedPatientIdIsIgnored() throws Exception {
    book(otherDentist, me, "09:00");

    String json =
        mockMvc
            .perform(
                availability(dentist, date)
                    .param("patientId", String.valueOf(otherPatient))
                    .with(as(ME, Role.PATIENT)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();

    assertEquals(without("09:00"), starts(json));
  }

  @Test
  void cancellingRestoresTheBlockedStarts() throws Exception {
    long id = insertLegacy(dentist, me, "10:15");
    assertStarts(dentist, date, without("10:15"));

    mockMvc
        .perform(
            patch("/appointments/{id}/status", id)
                .with(as("admin@availability.test", Role.ADMIN))
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("status", "CANCELLED"))))
        .andExpect(status().isOk());

    assertStarts(dentist, date, FULL_DAY);
  }

  @Test
  void aFullyBookedDayIsAnEmptyArray() throws Exception {
    for (int i = 0; i < FULL_DAY.size(); i += 2) {
      book(dentist, otherPatient, FULL_DAY.get(i));
    }

    assertStarts(dentist, date, List.of());
  }

  @Test
  void pastDatesAndWeekendsHaveNoStarts() throws Exception {
    LocalDate today = LocalDate.now();

    assertStarts(dentist, today.minusDays(1).toString(), List.of());
    for (DayOfWeek day : new DayOfWeek[] {DayOfWeek.SATURDAY, DayOfWeek.SUNDAY}) {
      assertStarts(dentist, today.with(TemporalAdjusters.next(day)).toString(), List.of());
    }
  }

  @Test
  void anUnknownDentistIsNotFound() throws Exception {
    mockMvc
        .perform(availability(999_999L, date).with(as(ME, Role.PATIENT)))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.error").value("Recurso no encontrado"))
        .andExpect(jsonPath("$.status").value(404));
  }

  @Test
  void malformedOrMissingParametersAreBadRequests() throws Exception {
    String id = String.valueOf(dentist);
    String[][] queries = {
      {null, date},
      {id, null},
      {"", date},
      {id, ""},
      {"abc", date},
      {id, "01/02/2027"},
      {id, "2027-02-30"}
    };

    for (String[] query : queries) {
      var request = get("/appointments/availability").with(as(ME, Role.PATIENT));
      if (query[0] != null) {
        request.param("dentistId", query[0]);
      }
      if (query[1] != null) {
        request.param("date", query[1]);
      }
      mockMvc
          .perform(request)
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.status").value(400))
          .andExpect(jsonPath("$.message").isNotEmpty());
    }
  }

  @Test
  void unauthenticatedRequestsAreUnauthorized() throws Exception {
    mockMvc.perform(availability(dentist, date)).andExpect(status().isUnauthorized());
  }

  @Test
  void adminCanQueryAvailabilityWithAndWithoutPatientId() throws Exception {
    book(dentist, otherPatient, "09:00");
    book(otherDentist, me, "11:00");

    String withoutPatient =
        mockMvc
            .perform(availability(dentist, date).with(as("admin@availability.test", Role.ADMIN)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertEquals(without("09:00"), starts(withoutPatient));

    String withPatient =
        mockMvc
            .perform(
                availability(dentist, date)
                    .param("patientId", String.valueOf(me))
                    .with(as("admin@availability.test", Role.ADMIN)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertEquals(without("09:00", "11:00"), starts(withPatient));
  }

  @Test
  void dentistAvailabilityIsForcedToOwnScheduleAndSupportsOptionalPatientId() throws Exception {
    book(dentist, otherPatient, "10:00");
    book(otherDentist, otherPatient, "14:00");
    book(otherDentist, me, "15:00");

    // Passing otherDentist as DENTIST must still query own dentist schedule (42001).
    String spoofed =
        mockMvc
            .perform(
                availability(otherDentist, date)
                    .with(as("dentist42001@availability.test", Role.DENTIST)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertEquals(without("10:00"), starts(spoofed));

    // Passing patientId also excludes that patient's appointment with another dentist.
    String withPatient =
        mockMvc
            .perform(
                availability(dentist, date)
                    .param("patientId", String.valueOf(me))
                    .with(as("dentist42001@availability.test", Role.DENTIST)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertEquals(without("10:00", "15:00"), starts(withPatient));
  }

  @Test
  void aDentistPrincipalWithoutADentistRowIsUnauthorized() throws Exception {
    mockMvc
        .perform(
            availability(dentist, date).with(as("ghost-dentist@availability.test", Role.DENTIST)))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void aPatientPrincipalWithoutAPatientRowIsUnauthorized() throws Exception {
    mockMvc
        .perform(availability(dentist, date).with(as("gone@availability.test", Role.PATIENT)))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void signedExtendedYearsAreBadRequests() throws Exception {
    for (String extended : new String[] {"+10000-01-03", "-0001-01-01"}) {
      mockMvc
          .perform(availability(dentist, extended).with(as(ME, Role.PATIENT)))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.error").value("Argumento inválido"))
          .andExpect(jsonPath("$.message").value("Fecha inválida: " + extended))
          .andExpect(jsonPath("$.path").value("/appointments/availability"))
          .andExpect(jsonPath("$.status").value(400))
          .andExpect(jsonPath("$.timestamp").isNotEmpty());
    }
  }

  @Test
  void aPatientWithAPendingPasswordChangeIsForbidden() throws Exception {
    User pending =
        User.builder()
            .email(ME)
            .password("{noop}placeholder-password")
            .role(Role.PATIENT)
            .mustChangePassword(true)
            .tokenVersion(0)
            .build();

    mockMvc
        .perform(
            availability(dentist, date)
                .with(
                    authentication(
                        UsernamePasswordAuthenticationToken.authenticated(
                            pending, null, pending.getAuthorities()))))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.status").value(403));
  }

  private static RequestPostProcessor as(String email, Role role) {
    return authentication(AppUserAuthentication.of(email, role));
  }

  private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder availability(
      long dentistId, String day) {
    return get("/appointments/availability")
        .param("dentistId", String.valueOf(dentistId))
        .param("date", day)
        .param("treatmentId", String.valueOf(treatment));
  }

  private void assertStarts(long dentistId, String day, List<String> expected) throws Exception {
    String json =
        mockMvc
            .perform(availability(dentistId, day).with(as(ME, Role.PATIENT)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertEquals(expected, starts(json));
  }

  private List<String> starts(String json) {
    return Arrays.asList(objectMapper.readValue(json, String[].class));
  }

  private static List<String> without(String... taken) {
    List<String> free = new ArrayList<>(FULL_DAY);
    for (String time : taken) {
      LocalTime start = LocalTime.parse(time);
      free.remove(start.minusMinutes(15).toString());
      free.remove(start.toString());
      free.remove(start.plusMinutes(15).toString());
    }
    return free;
  }

  private long book(long dentistId, long patientId, String time) throws Exception {
    AppointmentRequestDTO request =
        new AppointmentRequestDTO(dentistId, patientId, date, time, "private reason");
    request.setTreatmentId(treatment);
    return create("/appointments", request);
  }

  /** Inserts an existing appointment independently of the current booking contract. */
  private long insertLegacy(long dentistId, long patientId, String time) {
    jdbcTemplate.update(
        "INSERT INTO appointments (patient_id, dentist_id, date, time, description, status) "
            + "VALUES (?, ?, ?, ?, 'legacy', 'SCHEDULED')",
        patientId,
        dentistId,
        LocalDate.parse(date),
        LocalTime.parse(time));
    return jdbcTemplate.queryForObject("SELECT MAX(id) FROM appointments", Long.class);
  }

  private long createDentist(int number) throws Exception {
    return create(
        "/dentists",
        Map.of(
            "firstName",
            "Dr",
            "lastName",
            "Availability",
            "email",
            "dentist" + number + "@availability.test",
            "registrationNumber",
            number));
  }

  private long createPatient(int number) throws Exception {
    return create(
        "/patients",
        Map.of(
            "firstName",
            "Patient",
            "lastName",
            "Availability",
            "email",
            "patient" + number + "@availability.test",
            "phone",
            "11 1234-5678",
            "cardIdentity",
            number,
            "admissionDate",
            LocalDate.now().toString()));
  }

  private long create(String path, Object body) throws Exception {
    ResultActions result =
        mockMvc.perform(
            post(path)
                .with(as("admin@availability.test", Role.ADMIN))
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)));
    String json =
        result.andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
    return objectMapper.readTree(json).get("id").asLong();
  }
}
