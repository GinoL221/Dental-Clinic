package com.dh.dentalClinicMVC.dto;

import java.util.List;

/** A treatment reception can book, with its only duration and who performs it. */
public record ReceptionTreatmentDTO(
    Long id,
    String name,
    TreatmentResponseDTO.SpecialtyRef specialty,
    int durationMinutes,
    List<TreatmentResponseDTO.DentistRef> dentists) {}
