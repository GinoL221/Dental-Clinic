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
import com.dh.dentalClinicMVC.entity.Appointment;
import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.support.AppUserAuthentication;
import java.time.LocalDate;
import java.time.LocalTime;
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
class AppointmentPatientCancelControllerTest {

  private static final String ME = "patient62001@cancel.test";
  private static final String OTHER_PATIENT = "patient62002@cancel.test";
  private static final String DENTIST_EMAIL = "dentist52001@cancel.test";

  private static final List<String> FULL_DAY =
      List.of(
          "08:00", "08:15", "08:30", "08:45", "09:00", "09:15", "09:30", "09:45", "10:00", "10:15",
          "10:30", "10:45", "11:00", "11:15", "11:30", "11:45", "12:00", "12:15", "12:30", "12:45",
          "13:00", "13:15", "13:30", "13:45", "14:00", "14:15", "14:30", "14:45", "15:00", "15:15",
          "15:30", "15:45", "16:00", "16:15", "16:30", "16:45", "17:00", "17:15", "17:30");

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private IAppointmentRepository appointmentRepository;
  @Autowired private IDentistRepository dentistRepository;
  @Autowired private IPatientRepository patientRepository;
  @Autowired private JdbcTemplate jdbcTemplate;

  private final String futureDate = NextWeekday.fromToday().toString();

  private long dentist;
  private long me;
  private long otherPatient;
  private long treatment;

  @BeforeEach
  void createPeople() throws Exception {
    dentist = createDentist(52001);
    treatment = BookingTreatmentFixture.create(jdbcTemplate, "Cancel booking", dentist);
    me = createPatient(62001);
    otherPatient = createPatient(62002);
  }

  @Test
  void patientCancelsOwnFutureScheduledAppointmentAndFreesAvailability() throws Exception {
    long id = book(dentist, me, "10:00");
    assertStarts(dentist, futureDate, without("09:45", "10:00", "10:15"));
    var actor = AppUserAuthentication.of(ME, Role.PATIENT);
    ((User) actor.getPrincipal()).setId(731L);

    mockMvc
        .perform(patch("/appointments/{id}/cancel", id).with(authentication(actor)).with(csrf()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(id))
        .andExpect(jsonPath("$.patientId").value(me))
        .andExpect(jsonPath("$.dentistId").value(dentist))
        .andExpect(jsonPath("$.status").value("CANCELLED"));

    assertEquals(AppointmentStatus.CANCELLED, statusOf(id));
    assertStarts(dentist, futureDate, FULL_DAY);
    var event =
        jdbcTemplate.queryForMap(
            "SELECT * FROM appointment_events WHERE appointment_id = ? AND action = 'CANCELLED'",
            id);
    assertEquals(731L, event.get("actor_user_id"));
    assertEquals(ME, event.get("actor_email"));
    assertEquals("PATIENT", event.get("actor_role"));
    assertEquals("PATIENT", event.get("requested_by"));
    assertEquals("ONLINE", event.get("channel"));
    assertEquals("SCHEDULED", event.get("old_status"));
    assertEquals("CANCELLED", event.get("new_status"));

    // Re-booking the freed slot succeeds for another patient.
    book(dentist, otherPatient, "10:00");
  }

  @Test
  void patientCannotCancelAnotherPatientsAppointment() throws Exception {
    long otherAppointment = book(dentist, otherPatient, "10:00");

    mockMvc
        .perform(
            patch("/appointments/{id}/cancel", otherAppointment)
                .param("patientId", String.valueOf(otherPatient))
                .with(as(ME, Role.PATIENT))
                .with(csrf()))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.error").value("Acceso denegado"))
        .andExpect(jsonPath("$.status").value(403));

    assertEquals(AppointmentStatus.SCHEDULED, statusOf(otherAppointment));
    assertEquals(
        List.of("CREATED"),
        jdbcTemplate.queryForList(
            "SELECT action FROM appointment_events WHERE appointment_id = ?",
            String.class,
            otherAppointment));
  }

  @Test
  void cancellingAnotherPatientsPastOrCompletedAppointmentStillReturnsForbidden() throws Exception {
    long otherPast =
        saveDirect(
            dentist,
            otherPatient,
            LocalDate.now().minusDays(2),
            "10:00",
            AppointmentStatus.COMPLETED);

    mockMvc
        .perform(
            patch("/appointments/{id}/cancel", otherPast).with(as(ME, Role.PATIENT)).with(csrf()))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.status").value(403));

    assertEquals(AppointmentStatus.COMPLETED, statusOf(otherPast));
  }

  @Test
  void cancellingUnknownAppointmentReturnsNotFound() throws Exception {
    mockMvc
        .perform(
            patch("/appointments/{id}/cancel", 999_999L).with(as(ME, Role.PATIENT)).with(csrf()))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.error").value("Recurso no encontrado"))
        .andExpect(jsonPath("$.status").value(404));
  }

  @Test
  void nonNumericIdReturnsBadRequest() throws Exception {
    mockMvc
        .perform(patch("/appointments/abc/cancel").with(as(ME, Role.PATIENT)).with(csrf()))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.status").value(400));
  }

  @Test
  void nonScheduledStatusesReturnConflictWithoutMutating() throws Exception {
    for (AppointmentStatus status :
        new AppointmentStatus[] {
          AppointmentStatus.IN_PROGRESS, AppointmentStatus.COMPLETED, AppointmentStatus.CANCELLED
        }) {
      long id = book(dentist, me, timeFor(status));
      setStatusAsAdmin(id, status);

      mockMvc
          .perform(patch("/appointments/{id}/cancel", id).with(as(ME, Role.PATIENT)).with(csrf()))
          .andExpect(status().isConflict())
          .andExpect(jsonPath("$.error").value("Transición de estado inválida"))
          .andExpect(jsonPath("$.status").value(409));

      assertEquals(status, statusOf(id));
    }
  }

  @Test
  void cancellingOwnPastScheduledAppointmentReturnsConflictWithoutMutating() throws Exception {
    long pastId =
        saveDirect(dentist, me, LocalDate.now().minusDays(2), "10:00", AppointmentStatus.SCHEDULED);

    mockMvc
        .perform(patch("/appointments/{id}/cancel", pastId).with(as(ME, Role.PATIENT)).with(csrf()))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.error").value("Transición de estado inválida"))
        .andExpect(jsonPath("$.status").value(409));

    assertEquals(AppointmentStatus.SCHEDULED, statusOf(pastId));
  }

  @Test
  void onlyAuthenticatedActivePatientsMayCancel() throws Exception {
    long id = book(dentist, me, "11:00");

    // Unauthenticated -> 401
    mockMvc
        .perform(patch("/appointments/{id}/cancel", id).with(csrf()))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.status").value(401));

    // ADMIN and DENTIST -> 403
    mockMvc
        .perform(
            patch("/appointments/{id}/cancel", id)
                .with(as("admin@cancel.test", Role.ADMIN))
                .with(csrf()))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.status").value(403));

    mockMvc
        .perform(
            patch("/appointments/{id}/cancel", id)
                .with(as(DENTIST_EMAIL, Role.DENTIST))
                .with(csrf()))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.status").value(403));

    // Stale PATIENT principal without Patient row -> 401
    mockMvc
        .perform(
            patch("/appointments/{id}/cancel", id)
                .with(as("gone@cancel.test", Role.PATIENT))
                .with(csrf()))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.status").value(401));

    // PATIENT with mustChangePassword=true -> 403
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
            patch("/appointments/{id}/cancel", id)
                .with(
                    authentication(
                        UsernamePasswordAuthenticationToken.authenticated(
                            pending, null, pending.getAuthorities())))
                .with(csrf()))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.status").value(403));

    assertEquals(AppointmentStatus.SCHEDULED, statusOf(id));
  }

  @Test
  void patientStillCannotUseStaffStatusEndpoint() throws Exception {
    long id = book(dentist, me, "14:00");

    mockMvc
        .perform(
            patch("/appointments/{id}/status", id)
                .with(as(ME, Role.PATIENT))
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("status", "CANCELLED"))))
        .andExpect(status().isForbidden());

    assertEquals(AppointmentStatus.SCHEDULED, statusOf(id));
  }

  private static String timeFor(AppointmentStatus status) {
    return switch (status) {
      case IN_PROGRESS -> "09:00";
      case COMPLETED -> "10:00";
      case CANCELLED -> "11:00";
      case SCHEDULED -> "12:00";
    };
  }

  private void setStatusAsAdmin(long id, AppointmentStatus target) throws Exception {
    mockMvc
        .perform(
            patch("/appointments/{id}/status", id)
                .with(as("admin@cancel.test", Role.ADMIN))
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("status", target.name()))))
        .andExpect(status().isOk());
  }

  private long saveDirect(
      long dentistId, long patientId, LocalDate date, String time, AppointmentStatus status) {
    Appointment appointment = new Appointment();
    appointment.setDentist(dentistRepository.getReferenceById(dentistId));
    appointment.setPatient(patientRepository.getReferenceById(patientId));
    appointment.setDate(date);
    appointment.setTime(LocalTime.parse(time));
    appointment.setDescription("seeded directly");
    appointment.setStatus(status);
    return appointmentRepository.saveAndFlush(appointment).getId();
  }

  private AppointmentStatus statusOf(long id) {
    return appointmentRepository.findById(id).orElseThrow().getStatus();
  }

  private static RequestPostProcessor as(String email, Role role) {
    return authentication(AppUserAuthentication.of(email, role));
  }

  private void assertStarts(long dentistId, String day, List<String> expected) throws Exception {
    String json =
        mockMvc
            .perform(
                get("/appointments/availability")
                    .param("dentistId", String.valueOf(dentistId))
                    .param("treatmentId", String.valueOf(treatment))
                    .param("date", day)
                    .with(as(ME, Role.PATIENT)))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertEquals(expected, Arrays.asList(objectMapper.readValue(json, String[].class)));
  }

  private static List<String> without(String... taken) {
    List<String> free = new ArrayList<>(FULL_DAY);
    free.removeAll(List.of(taken));
    return free;
  }

  private long book(long dentistId, long patientId, String time) throws Exception {
    return create(
        "/appointments",
        new AppointmentRequestDTO(
            dentistId, patientId, futureDate, time, "checkup", treatment, null));
  }

  private long createDentist(int number) throws Exception {
    return create(
        "/dentists",
        Map.of(
            "firstName",
            "Dr",
            "lastName",
            "Cancel",
            "email",
            "dentist" + number + "@cancel.test",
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
            "Cancel",
            "email",
            "patient" + number + "@cancel.test",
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
                .with(as("admin@cancel.test", Role.ADMIN))
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)));
    String json =
        result.andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
    return objectMapper.readTree(json).get("id").asLong();
  }
}
