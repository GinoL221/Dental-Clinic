package com.dh.dentalClinicMVC.configuration;

import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Specialty;
import com.dh.dentalClinicMVC.entity.Treatment;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.ISpecialtyRepository;
import com.dh.dentalClinicMVC.repository.ITreatmentRepository;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Demo treatments of the four demo dentists, from the example catalogue in docs/clinic-model.md
 * (without General). Treatments are never deleted, so an empty catalogue is the only one that was
 * never seeded: with any treatment in it, what administration did is left alone.
 */
@Component
public class DemoTreatmentCatalogue {

  private static final String ORTHODONTICS = "Ortodoncia";
  private static final String ENDODONTICS = "Endodoncia";
  private static final String SURGERY = "Cirugía Oral";
  private static final String AESTHETICS = "Odontología Estética";
  private static final String PERIODONTICS = "Periodoncia";
  private static final String PEDIATRICS = "Odontología Pediátrica";

  private static final List<String> DEMO_DENTISTS =
      List.of(
          "maria.gonzalez@dentalclinic.com",
          "carlos.rodriguez@dentalclinic.com",
          "ana.martinez@dentalclinic.com",
          "luis.fernandez@dentalclinic.com");

  // Pediatric treatments have no direct booking until booking for minors is decided (REC-13a).
  private static final List<Entry> ENTRIES =
      List.of(
          direct(ORTHODONTICS, "Consulta inicial", 30),
          indicated(ORTHODONTICS, "Control", 30),
          indicated(ORTHODONTICS, "Retiro de aparatología", 60),
          indicated(ORTHODONTICS, "Colocación de aparatología", 90),
          direct(ENDODONTICS, "Consulta de evaluación", 30),
          indicated(ENDODONTICS, "Control posterior", 30),
          indicated(ENDODONTICS, "Tratamiento de conducto", 60, 90),
          direct(SURGERY, "Consulta de evaluación", 30),
          indicated(SURGERY, "Control posoperatorio", 30),
          indicated(SURGERY, "Extracción simple", 45),
          indicated(SURGERY, "Extracción compleja", 60, 90),
          direct(AESTHETICS, "Consulta estética", 30),
          indicated(AESTHETICS, "Blanqueamiento", 60),
          indicated(AESTHETICS, "Carillas", 90),
          direct(PERIODONTICS, "Evaluación periodontal", 30),
          indicated(PERIODONTICS, "Control", 30),
          indicated(PERIODONTICS, "Tratamiento periodontal", 60),
          indicated(PEDIATRICS, "Consulta inicial", 30),
          indicated(PEDIATRICS, "Control preventivo", 30),
          indicated(PEDIATRICS, "Restauración infantil", 45));

  private final ITreatmentRepository treatmentRepository;
  private final ISpecialtyRepository specialtyRepository;
  private final IDentistRepository dentistRepository;

  public DemoTreatmentCatalogue(
      ITreatmentRepository treatmentRepository,
      ISpecialtyRepository specialtyRepository,
      IDentistRepository dentistRepository) {
    this.treatmentRepository = treatmentRepository;
    this.specialtyRepository = specialtyRepository;
    this.dentistRepository = dentistRepository;
  }

  /** Runs inside the seeding transaction. Specialties and dentists no longer there are skipped. */
  @Transactional(propagation = Propagation.MANDATORY)
  public void seedIfEmpty() {
    if (treatmentRepository.count() > 0) {
      return;
    }
    List<Dentist> dentists =
        DEMO_DENTISTS.stream()
            .map(email -> dentistRepository.findByEmail(email).orElse(null))
            .filter(Objects::nonNull)
            .toList();
    for (Entry entry : ENTRIES) {
      specialtyRepository
          .findByName(entry.specialty())
          .ifPresent(specialty -> save(entry, specialty, dentists));
    }
  }

  private void save(Entry entry, Specialty specialty, List<Dentist> dentists) {
    Treatment treatment = new Treatment();
    treatment.setName(entry.name());
    treatment.setSpecialty(specialty);
    treatment.getDurations().addAll(entry.durations());
    treatment.setDirectBooking(entry.directBooking());
    Treatment saved = treatmentRepository.save(treatment);
    dentists.stream()
        .filter(dentist -> dentist.getSpecialties().contains(specialty))
        .forEach(dentist -> dentist.getTreatments().add(saved));
  }

  private static Entry direct(String specialty, String name, int minutes) {
    return new Entry(specialty, name, Set.of(minutes), true);
  }

  private static Entry indicated(String specialty, String name, Integer... minutes) {
    return new Entry(specialty, name, Set.of(minutes), false);
  }

  private record Entry(
      String specialty, String name, Set<Integer> durations, boolean directBooking) {}
}
