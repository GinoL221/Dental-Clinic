package com.dh.dentalClinicMVC.controller;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doReturn;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.dh.dentalClinicMVC.dto.PatientRequestDTO;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.exception.StalePrincipalException;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.repository.IUserRepository;
import com.dh.dentalClinicMVC.service.IPatientService;
import com.dh.dentalClinicMVC.service.impl.PatientServiceImpl;
import com.dh.dentalClinicMVC.support.AppUserAuthentication;
import jakarta.persistence.EntityManager;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.context.transaction.TestTransaction;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@ExtendWith(OutputCaptureExtension.class)
@Transactional
class PatientTemporaryPasswordTest {
  @Autowired private MockMvc mockMvc;
  @MockitoSpyBean private IPatientRepository patients;
  @Autowired private IUserRepository users;
  @Autowired private PasswordEncoder encoder;
  @Autowired private ObjectMapper mapper;
  @Autowired private IPatientService patientService;
  @Autowired private EntityManager entityManager;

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
  void staleResetDoesNotExposePassword(CapturedOutput output) throws Exception {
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
    Logger logger = (Logger) LoggerFactory.getLogger(PatientServiceImpl.class);
    ListAppender<ILoggingEvent> appender = new ListAppender<>();
    appender.start();
    logger.addAppender(appender);
    try {
      mockMvc
          .perform(
              post("/patients/{id}/temporary-password", patient.getId())
                  .with(
                      SecurityMockMvcRequestPostProcessors.authentication(
                          AppUserAuthentication.of("admin@example.test", Role.ADMIN))))
          .andExpect(status().isConflict())
          .andExpect(jsonPath("$.temporaryPassword").doesNotExist());
      assertEquals(1, appender.list.size());
      ILoggingEvent event = appender.list.get(0);
      assertEquals(
          "Temporary password rejected for patient id {}: the account changed", event.getMessage());
      assertArrayEquals(new Object[] {patient.getId()}, event.getArgumentArray());
      assertTrue(
          output
              .getAll()
              .contains("Temporary password rejected for patient id " + patient.getId() + ":"));
      assertFalse(output.getAll().contains("eva.temp@example.test"));
      assertFalse(
          output
              .getAll()
              .contains("Temporary password generated for patient id " + patient.getId()));
    } finally {
      logger.detachAppender(appender);
      appender.stop();
    }
  }

  @Test
  void updateOwnRejectsNullPrincipalIdWithoutChangingPatient() {
    Patient patient = new Patient();
    patient.setFirstName("Nora");
    patient.setLastName("Test");
    patient.setEmail("nora.update@example.test");
    patient.setPassword("old-hash");
    patient.setRole(Role.PATIENT);
    patient.setCardIdentity(76543213);
    patient.setAdmissionDate(LocalDate.of(2025, 1, 1));
    patients.saveAndFlush(patient);
    Long id = patient.getId();
    int version = patient.getTokenVersion();
    PatientRequestDTO request = new PatientRequestDTO();
    request.setFirstName("Changed");
    request.setLastName("Test");
    request.setEmail(patient.getEmail());
    request.setCardIdentity(patient.getCardIdentity());
    request.setAdmissionDate(patient.getAdmissionDate());

    assertThrows(
        StalePrincipalException.class, () -> patientService.updateOwn(id, request, null, version));
    entityManager.clear();
    Patient saved = patients.findById(id).orElseThrow();
    assertEquals("Nora", saved.getFirstName());
    assertEquals("Test", saved.getLastName());
    assertEquals("nora.update@example.test", saved.getEmail());
    assertEquals(Integer.valueOf(76543213), saved.getCardIdentity());
    assertEquals(LocalDate.of(2025, 1, 1), saved.getAdmissionDate());
    assertEquals("old-hash", saved.getPassword());
    assertEquals(Role.PATIENT, saved.getRole());
    assertEquals(version, saved.getTokenVersion());
    assertFalse(saved.isMustChangePassword());
  }

  @Test
  void rolledBackResetDoesNotLogSuccess(CapturedOutput output) throws Exception {
    Patient patient = new Patient();
    patient.setFirstName("Lia");
    patient.setLastName("Test");
    patient.setEmail("lia.rollback@example.test");
    patient.setPassword("old-hash");
    patient.setRole(Role.PATIENT);
    patient.setCardIdentity(76543214);
    patient.setAdmissionDate(LocalDate.of(2025, 1, 1));
    patients.saveAndFlush(patient);
    String line = "Temporary password generated for patient id " + patient.getId();

    mockMvc
        .perform(
            post("/patients/{id}/temporary-password", patient.getId())
                .with(
                    SecurityMockMvcRequestPostProcessors.authentication(
                        AppUserAuthentication.of("admin@example.test", Role.ADMIN))))
        .andExpect(status().isOk());
    assertFalse(output.getAll().contains(line));
    TestTransaction.flagForRollback();
    TestTransaction.end();
    assertFalse(output.getAll().contains(line));
  }

  @Test
  void resetIsLoggedOnlyOnceCommittedAndWithoutPersonalData(CapturedOutput output)
      throws Exception {
    Patient patient = new Patient();
    patient.setFirstName("Iris");
    patient.setLastName("Test");
    patient.setEmail("iris.temp@example.test");
    patient.setPassword("old-hash");
    patient.setRole(Role.PATIENT);
    patient.setCardIdentity(76543212);
    patient.setAdmissionDate(LocalDate.of(2025, 1, 1));
    patients.saveAndFlush(patient);
    String line = "Temporary password generated for patient id " + patient.getId();
    try {
      String body =
          mockMvc
              .perform(
                  post("/patients/{id}/temporary-password", patient.getId())
                      .with(
                          SecurityMockMvcRequestPostProcessors.authentication(
                              AppUserAuthentication.of("admin@example.test", Role.ADMIN))))
              .andExpect(status().isOk())
              .andReturn()
              .getResponse()
              .getContentAsString();
      assertFalse(output.getAll().contains(line));

      TestTransaction.flagForCommit();
      TestTransaction.end();

      assertTrue(output.getAll().contains(line));
      assertFalse(
          output.getAll().contains(mapper.readTree(body).get("temporaryPassword").asString()));
      assertFalse(output.getAll().contains("iris.temp@example.test"));
    } finally {
      if (!TestTransaction.isActive()) patients.deleteById(patient.getId());
    }
  }
}
