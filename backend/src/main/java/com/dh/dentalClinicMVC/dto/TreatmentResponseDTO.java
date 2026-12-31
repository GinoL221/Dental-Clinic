package com.dh.dentalClinicMVC.dto;

import java.util.List;

/** Catalogue entry as administration sees it. Dentists are reduced to their id and name. */
public record TreatmentResponseDTO(
    Long id,
    String name,
    SpecialtyRef specialty,
    List<Integer> durations,
    boolean directBooking,
    boolean active,
    List<DentistRef> dentists) {

  public record SpecialtyRef(Long id, String name) {}

  public record DentistRef(Long id, String firstName, String lastName) {}
}
