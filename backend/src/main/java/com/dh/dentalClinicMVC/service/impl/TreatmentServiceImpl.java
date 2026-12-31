package com.dh.dentalClinicMVC.service.impl;

import com.dh.dentalClinicMVC.dto.TreatmentRequestDTO;
import com.dh.dentalClinicMVC.dto.TreatmentResponseDTO;
import com.dh.dentalClinicMVC.dto.TreatmentResponseMapper;
import com.dh.dentalClinicMVC.dto.TreatmentUpdateDTO;
import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Specialty;
import com.dh.dentalClinicMVC.entity.Treatment;
import com.dh.dentalClinicMVC.exception.DuplicateResourceException;
import com.dh.dentalClinicMVC.exception.ResourceInUseException;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.ISpecialtyRepository;
import com.dh.dentalClinicMVC.repository.ITreatmentRepository;
import com.dh.dentalClinicMVC.service.ITreatmentService;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Catalogue writes lock the treatment row, and creating or editing lock its specialty first so that
 * names are checked one at a time. Enabling and disabling lock the dentist's user row first, as
 * unassigning a specialty does. All run at READ_COMMITTED so reads made after the locks see the
 * latest committed data.
 */
@Service
public class TreatmentServiceImpl implements ITreatmentService {

  /** Shared with the database's unique constraint, which decides simultaneous creations. */
  public static final String DUPLICATE_NAME_MESSAGE =
      "Ya existe una prestación con ese nombre en la especialidad. Usá otro nombre o editá la"
          + " existente, aunque esté desactivada";

  private static final Set<Integer> ALLOWED_DURATIONS = Set.of(30, 45, 60, 90);

  private final ITreatmentRepository treatmentRepository;
  private final ISpecialtyRepository specialtyRepository;
  private final IDentistRepository dentistRepository;
  private final IAppointmentRepository appointmentRepository;

  public TreatmentServiceImpl(
      ITreatmentRepository treatmentRepository,
      ISpecialtyRepository specialtyRepository,
      IDentistRepository dentistRepository,
      IAppointmentRepository appointmentRepository) {
    this.treatmentRepository = treatmentRepository;
    this.specialtyRepository = specialtyRepository;
    this.dentistRepository = dentistRepository;
    this.appointmentRepository = appointmentRepository;
  }

  @Override
  @Transactional(readOnly = true)
  public List<TreatmentResponseDTO> findAll() {
    return treatmentRepository.findCatalogue().stream()
        .map(TreatmentResponseMapper::toDTO)
        .toList();
  }

  @Override
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public TreatmentResponseDTO save(TreatmentRequestDTO request) throws ResourceNotFoundException {
    Set<Integer> durations = validDurations(request.durations(), request.directBooking());
    treatmentRepository.lockSpecialtyById(request.specialtyId());
    Specialty specialty =
        specialtyRepository
            .findById(request.specialtyId())
            .orElseThrow(
                () ->
                    new ResourceNotFoundException(
                        "Especialidad no encontrada con id: " + request.specialtyId()));
    requireFreeName(specialty.getId(), request.name(), null);

    Treatment treatment = new Treatment();
    treatment.setName(request.name());
    treatment.setSpecialty(specialty);
    treatment.setDurations(durations);
    treatment.setDirectBooking(request.directBooking());
    return TreatmentResponseMapper.toDTO(treatmentRepository.save(treatment));
  }

  @Override
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public TreatmentResponseDTO update(Long id, TreatmentUpdateDTO request)
      throws ResourceNotFoundException {
    treatmentRepository.lockSpecialtyById(
        treatmentRepository.findSpecialtyId(id).orElseThrow(() -> treatmentNotFound(id)));
    Treatment treatment = lockTreatment(id);
    Set<Integer> durations = validDurations(request.durations(), request.directBooking());
    requireFreeName(treatment.getSpecialty().getId(), request.name(), id);

    treatment.setName(request.name());
    treatment.getDurations().retainAll(durations);
    treatment.getDurations().addAll(durations);
    treatment.setDirectBooking(request.directBooking());
    treatment.setActive(request.active());
    return TreatmentResponseMapper.toDTO(treatment);
  }

  @Override
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void enableDentist(Long treatmentId, Long dentistId) throws ResourceNotFoundException {
    appointmentRepository.lockUserById(dentistId);
    Treatment treatment = lockTreatment(treatmentId);
    Dentist dentist = findDentist(dentistId);
    if (!dentist.getSpecialties().contains(treatment.getSpecialty())) {
      throw new ResourceInUseException(
          "El odontólogo no tiene la especialidad de esta prestación. Asignásela antes de"
              + " habilitarlo");
    }
    dentist.getTreatments().add(treatment);
  }

  @Override
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void disableDentist(Long treatmentId, Long dentistId) throws ResourceNotFoundException {
    appointmentRepository.lockUserById(dentistId);
    Treatment treatment = lockTreatment(treatmentId);
    findDentist(dentistId).getTreatments().remove(treatment);
  }

  /** Locks the row before reading it, so nothing read earlier can be stale. */
  private Treatment lockTreatment(Long id) throws ResourceNotFoundException {
    if (treatmentRepository.lockById(id).isEmpty()) {
      throw treatmentNotFound(id);
    }
    return treatmentRepository.findById(id).orElseThrow(() -> treatmentNotFound(id));
  }

  private static ResourceNotFoundException treatmentNotFound(Long id) {
    return new ResourceNotFoundException("Prestación no encontrada con id: " + id);
  }

  private Dentist findDentist(Long id) throws ResourceNotFoundException {
    return dentistRepository
        .findById(id)
        .orElseThrow(() -> new ResourceNotFoundException("Dentista no encontrado con id: " + id));
  }

  private void requireFreeName(Long specialtyId, String name, @Nullable Long excludedId) {
    if (treatmentRepository.existsByName(specialtyId, name, excludedId)) {
      throw new DuplicateResourceException(DUPLICATE_NAME_MESSAGE);
    }
  }

  private static Set<Integer> validDurations(List<Integer> requested, boolean directBooking) {
    Set<Integer> durations = new HashSet<>();
    for (Integer minutes : requested) {
      // Set.of rejects a null lookup.
      if (minutes == null || !ALLOWED_DURATIONS.contains(minutes)) {
        throw new IllegalArgumentException("Las duraciones permitidas son 30, 45, 60 y 90 minutos");
      }
      if (!durations.add(minutes)) {
        throw new IllegalArgumentException("No repitas duraciones");
      }
    }
    if (durations.isEmpty()) {
      throw new IllegalArgumentException("Indicá al menos una duración");
    }
    if (directBooking && durations.size() > 1) {
      throw new IllegalArgumentException(
          "Una prestación con reserva directa admite una sola duración");
    }
    return durations;
  }
}
