package com.dh.dentalClinicMVC.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.service.IDentistService;
import com.dh.dentalClinicMVC.service.IPatientService;
import com.dh.dentalClinicMVC.support.WithMockAppUser;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

/** Updating a patient or a dentist never turns them into staff: same outcome as for ADMIN. */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class ReceptionistRoleAssignmentTest {

  @Autowired private MockMvc mockMvc;
  @Autowired private IPatientRepository patientRepository;
  @Autowired private IDentistRepository dentistRepository;
  @Autowired private IPatientService patientService;
  @Autowired private IDentistService dentistService;
  @PersistenceContext private EntityManager entityManager;

  @ParameterizedTest
  @EnumSource(
      value = Role.class,
      names = {"ADMIN", "RECEPTIONIST"})
  void patientUpdateNeverAssignsAStaffRole(Role role) {
    Patient stored = seedPatient();
    Patient change = new Patient();
    change.setId(stored.getId());
    change.setRole(role);

    patientService.update(change);
    entityManager.flush();
    entityManager.clear();

    assertEquals(Role.PATIENT, patientRepository.findById(stored.getId()).orElseThrow().getRole());
  }

  @ParameterizedTest
  @EnumSource(
      value = Role.class,
      names = {"ADMIN", "RECEPTIONIST"})
  void dentistUpdateNeverAssignsAStaffRole(Role role) {
    Dentist stored = seedDentist();
    Dentist change = new Dentist();
    change.setId(stored.getId());
    change.setRole(role);

    dentistService.update(change);
    entityManager.flush();
    entityManager.clear();

    assertEquals(Role.DENTIST, dentistRepository.findById(stored.getId()).orElseThrow().getRole());
  }

  @Test
  @WithMockAppUser(role = Role.ADMIN)
  void patientUpdateRequestCarryingTheRoleLeavesItUnchanged() throws Exception {
    Patient stored = seedPatient();

    mockMvc
        .perform(
            put("/patients/{id}", stored.getId())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"firstName\":\"Ana\",\"lastName\":\"Paz\",\"email\":\"ana@test.com\","
                        + "\"phone\":\"1112345678\",\"cardIdentity\":123,\"admissionDate\":\"2025-01-01\","
                        + "\"role\":\"RECEPTIONIST\"}"))
        .andExpect(status().isOk());
    entityManager.flush();
    entityManager.clear();

    assertEquals(Role.PATIENT, patientRepository.findById(stored.getId()).orElseThrow().getRole());
  }

  @Test
  @WithMockAppUser(role = Role.ADMIN)
  void dentistUpdateRequestCarryingTheRoleLeavesItUnchanged() throws Exception {
    Dentist stored = seedDentist();

    mockMvc
        .perform(
            put("/dentists/{id}", stored.getId())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"firstName\":\"Ana\",\"lastName\":\"Paz\",\"email\":\"bruno@test.com\","
                        + "\"registrationNumber\":456,\"role\":\"RECEPTIONIST\"}"))
        .andExpect(status().isOk());
    entityManager.flush();
    entityManager.clear();

    assertEquals(Role.DENTIST, dentistRepository.findById(stored.getId()).orElseThrow().getRole());
  }

  private Patient seedPatient() {
    Patient patient = new Patient();
    patient.setFirstName("Ana");
    patient.setLastName("Paz");
    patient.setEmail("ana@test.com");
    patient.setPassword("encoded");
    patient.setRole(Role.PATIENT);
    patient.setCardIdentity(123);
    patient.setAdmissionDate(LocalDate.of(2025, 1, 1));
    return patientRepository.save(patient);
  }

  private Dentist seedDentist() {
    Dentist dentist = new Dentist();
    dentist.setFirstName("Bruno");
    dentist.setLastName("Diaz");
    dentist.setEmail("bruno@test.com");
    dentist.setPassword("encoded");
    dentist.setRole(Role.DENTIST);
    dentist.setRegistrationNumber(456);
    return dentistRepository.save(dentist);
  }
}
