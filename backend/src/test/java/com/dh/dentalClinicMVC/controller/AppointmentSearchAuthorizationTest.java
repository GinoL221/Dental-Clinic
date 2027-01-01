package com.dh.dentalClinicMVC.controller;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.dto.AppointmentRequestDTO;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.support.AppUserAuthentication;
import com.dh.dentalClinicMVC.support.WithMockAppUser;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.annotation.Rollback;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@Rollback
class AppointmentSearchAuthorizationTest {

  @Autowired private MockMvc mockMvc;

  @Autowired private ObjectMapper objectMapper;

  @Autowired private JdbcTemplate jdbcTemplate;

  @Test
  @WithMockAppUser(username = "patient-search-owner@test.com", role = Role.PATIENT)
  void patientSearchIgnoresPatientOverrideAndDoesNotEnumerateOtherAppointments() throws Exception {
    SearchFixture fixture =
        createFixture("patient-search-owner@test.com", "dentist-search-owner@test.com");

    mockMvc
        .perform(
            get("/appointments/search")
                .param("patient", Long.toString(fixture.otherPatientId()))
                .accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(1))
        .andExpect(jsonPath("$.content[0].description").value("Own appointment"));

    mockMvc
        .perform(get("/appointments/search").accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(1))
        .andExpect(jsonPath("$.content[0].description").value("Own appointment"));
  }

  @Test
  @WithMockAppUser(username = "dentist-search-owner@test.com", role = Role.DENTIST)
  void dentistSearchIgnoresDentistOverrideAndDoesNotEnumerateOtherAppointments() throws Exception {
    SearchFixture fixture =
        createFixture("patient-search-dentist@test.com", "dentist-search-owner@test.com");

    mockMvc
        .perform(
            get("/appointments/search")
                .param("dentist", Long.toString(fixture.otherDentistId()))
                .accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(1))
        .andExpect(jsonPath("$.content[0].description").value("Own appointment"));

    mockMvc
        .perform(get("/appointments/search").accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(1))
        .andExpect(jsonPath("$.content[0].description").value("Own appointment"));
  }

  @Test
  @WithMockAppUser(username = "admin-search@test.com", role = Role.ADMIN)
  void adminSearchRemainsUnrestrictedAndHonorsOwnerFilters() throws Exception {
    SearchFixture fixture =
        createFixture("patient-search-admin@test.com", "dentist-search-admin@test.com");

    mockMvc
        .perform(get("/appointments/search").accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(2));

    mockMvc
        .perform(
            get("/appointments/search")
                .param("patient", Long.toString(fixture.otherPatientId()))
                .param("dentist", Long.toString(fixture.otherDentistId()))
                .accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(1))
        .andExpect(jsonPath("$.content[0].description").value("Other appointment"));
  }

  @Test
  @WithMockAppUser(username = "stale-search-patient@test.com", role = Role.PATIENT)
  void stalePatientPrincipalReturnsUnauthorized() throws Exception {
    mockMvc
        .perform(get("/appointments/search").accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.status").value(401));
  }

  @Test
  @WithMockAppUser(username = "stale-search-dentist@test.com", role = Role.DENTIST)
  void staleDentistPrincipalReturnsUnauthorized() throws Exception {
    mockMvc
        .perform(get("/appointments/search").accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.status").value(401));
  }

  @Test
  @WithMockAppUser(username = "admin-search-bounds@test.com", role = Role.ADMIN)
  void searchPaginationClampsExcessiveSizeAndNegativePage() throws Exception {
    mockMvc
        .perform(
            get("/appointments/search")
                .param("page", "-3")
                .param("size", "5000")
                .accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.number").value(0))
        .andExpect(jsonPath("$.size").value(100));

    mockMvc
        .perform(
            get("/appointments/search")
                .param("page", "0")
                .param("size", "0")
                .accept(MediaType.APPLICATION_JSON))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.size").value(1));
  }

  private SearchFixture createFixture(String patientEmail, String dentistEmail) throws Exception {
    long ownDentistId = createDentistAsAdmin(9921, dentistEmail);
    long ownPatientId = createPatientAsAdmin(9921, patientEmail);
    createAppointmentAsAdmin(ownDentistId, ownPatientId, "Own appointment");

    long otherDentistId = createDentistAsAdmin(9922, "dentist-search-other@test.com");
    long otherPatientId = createPatientAsAdmin(9922, "patient-search-other@test.com");
    createAppointmentAsAdmin(otherDentistId, otherPatientId, "Other appointment");

    return new SearchFixture(ownPatientId, otherPatientId, ownDentistId, otherDentistId);
  }

  private long createDentistAsAdmin(int registrationNumber, String email) throws Exception {
    Map<String, Object> request = new HashMap<>();
    request.put("registrationNumber", registrationNumber);
    request.put("firstName", "Search");
    request.put("lastName", "Dentist");
    request.put("email", email);

    String response =
        mockMvc
            .perform(
                post("/dentists")
                    .with(csrf())
                    .with(adminRequest())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(request)))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return objectMapper.readTree(response).get("id").asLong();
  }

  private long createPatientAsAdmin(int cardIdentity, String email) throws Exception {
    Map<String, Object> request = new HashMap<>();
    request.put("cardIdentity", cardIdentity);
    request.put("phone", "11 1234-5678");
    request.put("firstName", "Search");
    request.put("lastName", "Patient");
    request.put("email", email);
    request.put("admissionDate", LocalDate.now().toString());

    String response =
        mockMvc
            .perform(
                post("/patients")
                    .with(csrf())
                    .with(adminRequest())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(request)))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return objectMapper.readTree(response).get("id").asLong();
  }

  private void createAppointmentAsAdmin(long dentistId, long patientId, String description)
      throws Exception {
    long treatment =
        BookingTreatmentFixture.create(jdbcTemplate, "Search booking " + dentistId, dentistId);
    AppointmentRequestDTO request =
        new AppointmentRequestDTO(
            dentistId, patientId, NextWeekday.fromToday().toString(), "10:00", description);
    request.setTreatmentId(treatment);

    mockMvc
        .perform(
            post("/appointments")
                .with(csrf())
                .with(adminRequest())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
        .andExpect(status().isCreated());
  }

  private static RequestPostProcessor adminRequest() {
    return SecurityMockMvcRequestPostProcessors.authentication(
        AppUserAuthentication.of("admin-search@test.com", Role.ADMIN));
  }

  private record SearchFixture(
      long ownPatientId, long otherPatientId, long ownDentistId, long otherDentistId) {}
}
