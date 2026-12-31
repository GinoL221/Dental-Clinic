package com.dh.dentalClinicMVC.service;

import com.dh.dentalClinicMVC.dto.TreatmentRequestDTO;
import com.dh.dentalClinicMVC.dto.TreatmentResponseDTO;
import com.dh.dentalClinicMVC.dto.TreatmentUpdateDTO;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import java.util.List;

public interface ITreatmentService {
  List<TreatmentResponseDTO> findAll();

  TreatmentResponseDTO save(TreatmentRequestDTO request) throws ResourceNotFoundException;

  TreatmentResponseDTO update(Long id, TreatmentUpdateDTO request) throws ResourceNotFoundException;

  void enableDentist(Long treatmentId, Long dentistId) throws ResourceNotFoundException;

  void disableDentist(Long treatmentId, Long dentistId) throws ResourceNotFoundException;
}
