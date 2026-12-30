package com.dh.dentalClinicMVC.service;

import com.dh.dentalClinicMVC.dto.ReceptionistRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionistResponseDTO;
import java.util.List;

public interface IReceptionistService {
  List<ReceptionistResponseDTO> findAll();

  ReceptionistResponseDTO create(ReceptionistRequestDTO request);
}
