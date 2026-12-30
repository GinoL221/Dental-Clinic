package com.dh.dentalClinicMVC.service;

import com.dh.dentalClinicMVC.dto.ReceptionistRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionistResponseDTO;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import java.util.List;

public interface IReceptionistService {
  List<ReceptionistResponseDTO> findAll();

  ReceptionistResponseDTO create(ReceptionistRequestDTO request);

  /** Replaces the password of a reception account with a one-time temporary one. */
  ReceptionistResponseDTO resetPassword(Long id) throws ResourceNotFoundException;
}
