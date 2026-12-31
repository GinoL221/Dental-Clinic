package com.dh.dentalClinicMVC.configuration;

import com.dh.dentalClinicMVC.dto.TreatmentResponseDTO;
import com.dh.dentalClinicMVC.service.ITreatmentService;
import java.util.List;
import java.util.stream.Collectors;

/**
 * The approved demo catalogue (docs/clinic-model.md, without General), written out in full:
 * specialty | name | minutes | booking | state | enabled dentists.
 */
final class DemoCatalogueExpectation {

  static final List<String> ROWS =
      List.of(
              "Cirugía Oral | Consulta de evaluación | [30] | direct | active | Ana, Carlos",
              "Cirugía Oral | Control posoperatorio | [30] | indication | active | Ana, Carlos",
              "Cirugía Oral | Extracción compleja | [60, 90] | indication | active | Ana, Carlos",
              "Cirugía Oral | Extracción simple | [45] | indication | active | Ana, Carlos",
              "Endodoncia | Consulta de evaluación | [30] | direct | active | Carlos",
              "Endodoncia | Control posterior | [30] | indication | active | Carlos",
              "Endodoncia | Tratamiento de conducto | [60, 90] | indication | active | Carlos",
              "Odontología Estética | Blanqueamiento | [60] | indication | active | Luis, María",
              "Odontología Estética | Carillas | [90] | indication | active | Luis, María",
              "Odontología Estética | Consulta estética | [30] | direct | active | Luis, María",
              "Odontología Pediátrica | Consulta inicial | [30] | indication | active | Luis",
              "Odontología Pediátrica | Control preventivo | [30] | indication | active | Luis",
              "Odontología Pediátrica | Restauración infantil | [45] | indication | active | Luis",
              "Ortodoncia | Colocación de aparatología | [90] | indication | active | María",
              "Ortodoncia | Consulta inicial | [30] | direct | active | María",
              "Ortodoncia | Control | [30] | indication | active | María",
              "Ortodoncia | Retiro de aparatología | [60] | indication | active | María",
              "Periodoncia | Control | [30] | indication | active | Ana",
              "Periodoncia | Evaluación periodontal | [30] | direct | active | Ana",
              "Periodoncia | Tratamiento periodontal | [60] | indication | active | Ana")
          .stream()
          .sorted()
          .toList();

  private DemoCatalogueExpectation() {}

  static List<String> rows(ITreatmentService treatmentService) {
    return treatmentService.findAll().stream().map(DemoCatalogueExpectation::row).sorted().toList();
  }

  private static String row(TreatmentResponseDTO treatment) {
    return String.join(
        " | ",
        treatment.specialty().name(),
        treatment.name(),
        treatment.durations().toString(),
        treatment.directBooking() ? "direct" : "indication",
        treatment.active() ? "active" : "inactive",
        treatment.dentists().stream()
            .map(TreatmentResponseDTO.DentistRef::firstName)
            .sorted()
            .collect(Collectors.joining(", ")));
  }
}
