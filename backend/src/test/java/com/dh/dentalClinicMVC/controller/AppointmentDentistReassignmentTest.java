package com.dh.dentalClinicMVC.controller;

import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.dto.AppointmentRequestDTO;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.support.AppUserAuthentication;
import com.dh.dentalClinicMVC.support.WithMockAppUser;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.annotation.Rollback;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

// Reuse the clock-mock context of ReceptionPatientControllerTest: evicting a context
// with create-drop can remove the shared H2 schema while other tests still use it.
@SpringBootTest(
    properties = {
      "app.rate-limit.auth.enabled=false",
      "app.rate-limit.reception-patients.enabled=false"
    })
@AutoConfigureMockMvc
@Transactional
@Rollback
class AppointmentDentistReassignmentTest {

  @Autowired private MockMvc mockMvc;

  @Autowired private ObjectMapper objectMapper;

  @Autowired private JdbcTemplate jdbcTemplate;

  @MockitoBean private ClinicClock clinicClock;

  private Long treatment;

  @BeforeEach
  void useCurrentClinicTime() {
    when(clinicClock.now()).thenAnswer(invocation -> new ClinicClock().now());
  }

  @Test
  @WithMockAppUser(username = "admin@test.com", role = Role.ADMIN)
  void adminCanReassignOnlyPatientAfterStartToday() throws Exception {
    assertParticipantReassignmentAfterStart(false);
  }

  @Test
  @WithMockAppUser(username = "admin@test.com", role = Role.ADMIN)
  void adminCanReassignOnlyDentistAfterStartToday() throws Exception {
    assertParticipantReassignmentAfterStart(true);
  }

  private void assertParticipantReassignmentAfterStart(boolean changeDentist) throws Exception {
    long dentist = createDentistAsAdmin(9921, "original_reassignment@test.com");
    long replacementDentist = createDentistAsAdmin(9922, "replacement_reassignment@test.com");
    long patient = createPatientAsAdmin(9921, "original_patient_reassignment@test.com");
    long replacementPatient =
        createPatientAsAdmin(9922, "replacement_patient_reassignment@test.com");
    String id = createAppointmentAsAdminAndGetId(dentist, patient, "Original");
    LocalDate today = LocalDate.of(2027, 3, 1);
    jdbcTemplate.update(
        "UPDATE appointments SET date = ?, time = ? WHERE id = ?",
        today,
        "10:00:00",
        Long.valueOf(id));
    when(clinicClock.now()).thenReturn(LocalDateTime.of(2027, 3, 1, 10, 1));
    AppointmentRequestDTO request =
        new AppointmentRequestDTO(
            changeDentist ? replacementDentist : dentist,
            changeDentist ? patient : replacementPatient,
            today.toString(),
            "10:00",
            "Reassigned");
    mockMvc
        .perform(
            put("/appointments/" + id)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.dentistId").value(changeDentist ? replacementDentist : dentist))
        .andExpect(jsonPath("$.patientId").value(changeDentist ? patient : replacementPatient));
  }

  @Test
  @WithMockAppUser(username = "dentist_reassignment_owner@test.com", role = Role.DENTIST)
  void dentistCannotReassignOwnedAppointment() throws Exception {
    long ownerDentistId = createDentistAsAdmin(9901, "dentist_reassignment_owner@test.com");
    long replacementDentistId = createDentistAsAdmin(9902, "dentist_reassignment_target@test.com");
    long patientId = createPatientAsAdmin(9901, "patient_reassignment@test.com");
    String appointmentId =
        createAppointmentAsAdminAndGetId(ownerDentistId, patientId, "Initial appointment");

    AppointmentRequestDTO updateRequest =
        new AppointmentRequestDTO(
            replacementDentistId,
            patientId,
            NextWeekday.fromToday().toString(),
            "11:00",
            "Unauthorized reassignment");

    mockMvc
        .perform(
            put("/appointments/" + appointmentId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(updateRequest)))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.error").value("Acceso denegado"))
        .andExpect(jsonPath("$.status").value(403))
        .andExpect(jsonPath("$.message").value("No tienes permisos para realizar esta acción"));

    mockMvc
        .perform(
            get("/appointments/" + appointmentId)
                .with(adminRequestPostProcessor())
                .accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.dentistId").value(ownerDentistId))
        .andExpect(jsonPath("$.dentist_id").doesNotExist())
        .andExpect(jsonPath("$.description").value("Initial appointment"));
  }

  @Test
  @WithMockAppUser(username = "admin@test.com", role = Role.ADMIN)
  void adminCanReassignAppointment() throws Exception {
    long originalDentistId = createDentistAsAdmin(9911, "dentist_admin_original@test.com");
    long replacementDentistId = createDentistAsAdmin(9912, "dentist_admin_replacement@test.com");
    long patientId = createPatientAsAdmin(9911, "patient_admin_reassignment@test.com");
    String appointmentId =
        createAppointmentAsAdminAndGetId(originalDentistId, patientId, "Admin reassignment target");

    AppointmentRequestDTO updateRequest =
        new AppointmentRequestDTO(
            replacementDentistId,
            patientId,
            NextWeekday.fromToday().toString(),
            "11:00",
            "Reassigned by admin");

    mockMvc
        .perform(
            put("/appointments/" + appointmentId)
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(updateRequest)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.dentistId").value(replacementDentistId))
        .andExpect(jsonPath("$.dentist_id").doesNotExist())
        .andExpect(jsonPath("$.description").value("Reassigned by admin"));
  }

  private long createDentistAsAdmin(int registrationNumber, String email) throws Exception {
    Map<String, Object> dentist = new HashMap<>();
    dentist.put("registrationNumber", registrationNumber);
    dentist.put("firstName", "Dr");
    dentist.put("lastName", "ReassignmentTest");
    dentist.put("email", email);

    String response =
        mockMvc
            .perform(
                post("/dentists")
                    .with(csrf())
                    .with(adminRequestPostProcessor())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(dentist)))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();

    long id = objectMapper.readTree(response).get("id").asLong();
    if (treatment == null) {
      treatment = BookingTreatmentFixture.create(jdbcTemplate, "Reassignment booking", id);
    } else {
      BookingTreatmentFixture.enable(jdbcTemplate, treatment, id);
    }
    return id;
  }

  private long createPatientAsAdmin(int cardIdentity, String email) throws Exception {
    Map<String, Object> patient = new HashMap<>();
    patient.put("cardIdentity", cardIdentity);
    patient.put("phone", "11 1234-5678");
    patient.put("firstName", "Test");
    patient.put("lastName", "Patient");
    patient.put("email", email);
    patient.put("admissionDate", LocalDate.now().toString());

    String response =
        mockMvc
            .perform(
                post("/patients")
                    .with(csrf())
                    .with(adminRequestPostProcessor())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(patient)))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();

    return objectMapper.readTree(response).get("id").asLong();
  }

  private String createAppointmentAsAdminAndGetId(
      long dentistId, long patientId, String description) throws Exception {
    AppointmentRequestDTO appointment =
        new AppointmentRequestDTO(
            dentistId, patientId, NextWeekday.fromToday().toString(), "10:00", description);
    appointment.setTreatmentId(treatment);

    String response =
        mockMvc
            .perform(
                post("/appointments")
                    .with(csrf())
                    .with(adminRequestPostProcessor())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(appointment)))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();

    return objectMapper.readTree(response).get("id").asString();
  }

  private static org.springframework.test.web.servlet.request.RequestPostProcessor
      adminRequestPostProcessor() {
    SecurityContext context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(AppUserAuthentication.of("admin@test.com", Role.ADMIN));
    return SecurityMockMvcRequestPostProcessors.securityContext(context);
  }
}
