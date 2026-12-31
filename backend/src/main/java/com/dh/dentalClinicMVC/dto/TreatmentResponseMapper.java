package com.dh.dentalClinicMVC.dto;

import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Treatment;
import java.util.Comparator;

/** Maps a treatment inside the transaction that loaded it. */
public final class TreatmentResponseMapper {

  // Users may be stored without a name.
  private static final Comparator<String> MISSING_LAST =
      Comparator.nullsLast(Comparator.naturalOrder());

  private static final Comparator<Dentist> BY_NAME =
      Comparator.comparing(Dentist::getLastName, MISSING_LAST)
          .thenComparing(Dentist::getFirstName, MISSING_LAST)
          .thenComparing(Dentist::getId);

  private TreatmentResponseMapper() {}

  public static TreatmentResponseDTO toDTO(Treatment treatment) {
    return new TreatmentResponseDTO(
        treatment.getId(),
        treatment.getName(),
        new TreatmentResponseDTO.SpecialtyRef(
            treatment.getSpecialty().getId(), treatment.getSpecialty().getName()),
        treatment.getDurations().stream().sorted().toList(),
        treatment.isDirectBooking(),
        treatment.isActive(),
        treatment.getDentists().stream()
            .sorted(BY_NAME)
            .map(
                dentist ->
                    new TreatmentResponseDTO.DentistRef(
                        dentist.getId(), dentist.getFirstName(), dentist.getLastName()))
            .toList());
  }
}
