package com.dh.dentalClinicMVC.service;

import com.dh.dentalClinicMVC.dto.ReceptionPatientIdentificationRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientIdentificationResponseDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientRegistrationRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientRegistrationResponseDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientSearchRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientSearchResponseDTO;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;

/** Finds, identifies and registers patients for reception; it never changes an existing one. */
public interface IReceptionPatientService {

  ReceptionPatientSearchResponseDTO search(ReceptionPatientSearchRequestDTO request);

  /** A match lets that account see the patient's upcoming appointments for 30 minutes. */
  ReceptionPatientIdentificationResponseDTO identify(
      ReceptionPatientIdentificationRequestDTO request, Long accountId)
      throws ResourceNotFoundException;

  ReceptionPatientRegistrationResponseDTO register(ReceptionPatientRegistrationRequestDTO request);
}
