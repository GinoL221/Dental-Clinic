package com.dh.dentalClinicMVC.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.entity.Appointment;
import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.support.WithMockAppUser;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(
    properties = {
      "spring.datasource.url=jdbc:h2:mem:demo-appointment-reasons;DB_CLOSE_DELAY=-1",
      "app.demo.enabled=true"
    })
@WithMockAppUser(role = Role.ADMIN)
class DemoAppointmentReasonTest {

  private static final String LEGACY = "Dolor en molar inferior";

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private IAppointmentRepository appointments;
  @Autowired private IDentistRepository dentists;
  @Autowired private IPatientRepository patients;
  @Autowired private JdbcTemplate jdbcTemplate;

  private Dentist dentist;
  private Patient patient;
  private long treatment;
  private long specialty;

  @BeforeEach
  void setUp() {
    Dentist newDentist = new Dentist();
    newDentist.setFirstName("Reason");
    newDentist.setLastName("Dentist");
    newDentist.setEmail("reason-dentist@test.com");
    newDentist.setRole(Role.DENTIST);
    newDentist.setRegistrationNumber(8801);
    dentist = dentists.save(newDentist);
    treatment = BookingTreatmentFixture.create(jdbcTemplate, "Reason booking", dentist.getId());
    specialty =
        jdbcTemplate.queryForObject(
            "SELECT specialty_id FROM treatments WHERE id = ?", Long.class, treatment);

    Patient newPatient = new Patient();
    newPatient.setFirstName("Reason");
    newPatient.setLastName("Patient");
    newPatient.setEmail("reason-patient@test.com");
    newPatient.setRole(Role.PATIENT);
    newPatient.setCardIdentity(8802);
    newPatient.setAdmissionDate(LocalDate.now());
    patient = patients.save(newPatient);
  }

  @AfterEach
  void tearDown() {
    appointments.deleteAll();
    jdbcTemplate.update("DELETE FROM appointment_events");
    patients.deleteAll();
    dentists.deleteAll();
    jdbcTemplate.update("DELETE FROM treatment_durations WHERE treatment_id = ?", treatment);
    jdbcTemplate.update("DELETE FROM treatments WHERE id = ?", treatment);
    jdbcTemplate.update("DELETE FROM specialties WHERE id = ?", specialty);
  }

  @ParameterizedTest
  @NullSource
  @ValueSource(
      strings = {
        "",
        "Control de rutina",
        "Limpieza dental",
        "Consulta de ortodoncia",
        "Revisión general"
      })
  void createAcceptsOfferedReasonsOrNone(String reason) throws Exception {
    mockMvc
        .perform(
            post("/appointments")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body("09:00", reason, true)))
        .andExpect(status().isCreated());
  }

  @ParameterizedTest
  @ValueSource(strings = {LEGACY, "control de rutina", "Control de rutina ", "   x"})
  void createRejectsFreeTextWithoutPersisting(String reason) throws Exception {
    mockMvc
        .perform(
            post("/appointments")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body("09:00", reason, true)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.status").value(400))
        .andExpect(jsonPath("$.message").isNotEmpty());

    assertThat(appointments.count()).isZero();
  }

  @Test
  void updateKeepsAnUnchangedLegacyReason() throws Exception {
    Long id = legacyAppointment().getId();

    mockMvc
        .perform(
            put("/appointments/{id}", id)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body("10:00", LEGACY, true)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.description").value(LEGACY));

    Appointment stored = appointments.findById(id).orElseThrow();
    assertThat(stored.getDescription()).isEqualTo(LEGACY);
    assertThat(stored.getTime()).isEqualTo(LocalTime.of(10, 0));
  }

  @ParameterizedTest
  @NullSource
  @ValueSource(strings = {"", "Limpieza dental"})
  void updateMayReplaceALegacyReasonWithAnOfferedOneOrNone(String reason) throws Exception {
    Long id = legacyAppointment().getId();

    mockMvc
        .perform(
            put("/appointments/{id}", id)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body("09:00", reason)))
        .andExpect(status().isOk());

    assertThat(appointments.findById(id).orElseThrow().getDescription()).isEqualTo(reason);
  }

  @Test
  void updateRejectsNewFreeTextWithoutMutating() throws Exception {
    Long id = legacyAppointment().getId();

    mockMvc
        .perform(
            put("/appointments/{id}", id)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body("10:00", "Otro texto libre", true)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.status").value(400));

    Appointment stored = appointments.findById(id).orElseThrow();
    assertThat(stored.getDescription()).isEqualTo(LEGACY);
    assertThat(stored.getTime()).isEqualTo(LocalTime.of(9, 0));
  }

  private Appointment legacyAppointment() {
    Appointment appointment = new Appointment();
    appointment.setDentist(dentist);
    appointment.setPatient(patient);
    appointment.setDate(NextWeekday.fromToday());
    appointment.setTime(LocalTime.of(9, 0));
    appointment.setDescription(LEGACY);
    appointment.setStatus(AppointmentStatus.SCHEDULED);
    return appointments.save(appointment);
  }

  private String body(String time, String reason) throws Exception {
    return body(time, reason, false);
  }

  private String body(String time, String reason, boolean selectTreatment) throws Exception {
    Map<String, Object> body = new HashMap<>();
    body.put("dentistId", dentist.getId());
    body.put("patientId", patient.getId());
    body.put("date", NextWeekday.fromToday().toString());
    body.put("time", time);
    body.put("description", reason);
    if (selectTreatment) {
      body.put("treatmentId", treatment);
    }
    return objectMapper.writeValueAsString(body);
  }
}
