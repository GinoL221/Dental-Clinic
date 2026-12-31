package com.dh.dentalClinicMVC.service;

import com.dh.dentalClinicMVC.dto.PatientRequestDTO;
import com.dh.dentalClinicMVC.dto.PatientResponseDTO;
import com.dh.dentalClinicMVC.dto.PatientTemporaryPasswordDTO;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.exception.DuplicateResourceException;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import java.util.List;
import java.util.Optional;

public interface IPatientService {
  Patient save(Patient patient);

  PatientResponseDTO save(PatientRequestDTO requestDTO) throws DuplicateResourceException;

  Optional<Patient> findById(Long id);

  void update(Patient patient);

  PatientResponseDTO update(Long id, PatientRequestDTO requestDTO)
      throws ResourceNotFoundException, DuplicateResourceException;

  PatientResponseDTO updateOwn(
      Long id, PatientRequestDTO requestDTO, Long principalId, int principalTokenVersion)
      throws ResourceNotFoundException;

  PatientTemporaryPasswordDTO resetPassword(Long id) throws ResourceNotFoundException;

  void delete(Long id) throws ResourceNotFoundException;

  List<Patient> findAll();

  Optional<Patient> findByCardIdentity(Integer cardIdentity);

  Optional<Patient> findByEmail(String email);

  Optional<PatientResponseDTO> findByEmailAsDTO(String email);

  boolean existsByEmail(String email);

  boolean existsByCardIdentity(Integer cardIdentity);

  PatientResponseDTO findByIdAsDTO(Long id);

  List<PatientResponseDTO> findAllAsDTO();
}
