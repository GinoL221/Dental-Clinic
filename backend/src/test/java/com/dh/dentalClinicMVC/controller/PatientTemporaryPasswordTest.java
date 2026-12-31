package com.dh.dentalClinicMVC.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doReturn;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.repository.IUserRepository;
import com.dh.dentalClinicMVC.support.AppUserAuthentication;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class PatientTemporaryPasswordTest {
  @Autowired private MockMvc mockMvc;
  @MockitoSpyBean private IPatientRepository patients;
  @Autowired private IUserRepository users;
  @Autowired private PasswordEncoder encoder;
  @Autowired private ObjectMapper mapper;

  @Test
  void adminCanIssueTemporaryPassword() throws Exception {
    Patient patient = new Patient();
    patient.setFirstName("Ana");
    patient.setLastName("Test");
    patient.setEmail("ana.temp@example.test");
    patient.setPassword("old-hash");
    patient.setRole(Role.PATIENT);
    patient.setCardIdentity(76543210);
    patient.setAdmissionDate(LocalDate.of(2025, 1, 1));
    patients.saveAndFlush(patient);
    var response =
        mockMvc
            .perform(
                post("/patients/{id}/temporary-password", patient.getId())
                    .with(
                        SecurityMockMvcRequestPostProcessors.authentication(
                            AppUserAuthentication.of("admin@example.test", Role.ADMIN))))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-store"))
            .andExpect(jsonPath("$.id").value(patient.getId()))
            .andExpect(jsonPath("$.temporaryPassword").isNotEmpty())
            .andReturn()
            .getResponse();
    String temporary =
        mapper.readTree(response.getContentAsString()).get("temporaryPassword").asString();
    Patient saved = patients.findById(patient.getId()).orElseThrow();
    assertTrue(encoder.matches(temporary, saved.getPassword()));
    assertTrue(saved.isMustChangePassword());
    assertEquals(1, saved.getTokenVersion());
    assertFalse(saved.getPassword().equals("old-hash"));
  }

  @Test
  void onlyAdminCanResetAndOtherAccountKindsLookMissing() throws Exception {
    User receptionist = new User();
    receptionist.setFirstName("Rita");
    receptionist.setLastName("Test");
    receptionist.setEmail("rita.reset@example.test");
    receptionist.setPassword("hash");
    receptionist.setRole(Role.RECEPTIONIST);
    users.saveAndFlush(receptionist);
    for (Role role : new Role[] {Role.PATIENT, Role.DENTIST, Role.RECEPTIONIST}) {
      mockMvc
          .perform(
              post("/patients/{id}/temporary-password", receptionist.getId())
                  .with(
                      SecurityMockMvcRequestPostProcessors.authentication(
                          AppUserAuthentication.of("other@example.test", role))))
          .andExpect(status().isForbidden());
    }
    mockMvc
        .perform(
            post("/patients/{id}/temporary-password", receptionist.getId())
                .with(
                    SecurityMockMvcRequestPostProcessors.authentication(
                        AppUserAuthentication.of("admin@example.test", Role.ADMIN))))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(
            post("/patients/{id}/temporary-password", 999999L)
                .with(
                    SecurityMockMvcRequestPostProcessors.authentication(
                        AppUserAuthentication.of("admin@example.test", Role.ADMIN))))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(post("/patients/{id}/temporary-password", receptionist.getId()))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void staleResetDoesNotExposePassword() throws Exception {
    Patient patient = new Patient();
    patient.setFirstName("Eva");
    patient.setLastName("Test");
    patient.setEmail("eva.temp@example.test");
    patient.setPassword("old-hash");
    patient.setRole(Role.PATIENT);
    patient.setCardIdentity(76543211);
    patient.setAdmissionDate(LocalDate.of(2025, 1, 1));
    patients.saveAndFlush(patient);
    doReturn(0).when(patients).replaceWithTemporaryPassword(anyLong(), anyInt(), any());
    mockMvc
        .perform(
            post("/patients/{id}/temporary-password", patient.getId())
                .with(
                    SecurityMockMvcRequestPostProcessors.authentication(
                        AppUserAuthentication.of("admin@example.test", Role.ADMIN))))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.temporaryPassword").doesNotExist());
  }
}
