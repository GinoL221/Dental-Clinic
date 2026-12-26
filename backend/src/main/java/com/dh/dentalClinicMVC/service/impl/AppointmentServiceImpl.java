package com.dh.dentalClinicMVC.service.impl;

import com.dh.dentalClinicMVC.dto.AppointmentDTO;
import com.dh.dentalClinicMVC.dto.AppointmentResponseMapper;
import com.dh.dentalClinicMVC.entity.Appointment;
import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.exception.InvalidPrincipalRoleException;
import com.dh.dentalClinicMVC.exception.InvalidStatusTransitionException;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import com.dh.dentalClinicMVC.exception.StalePrincipalException;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.service.IAppointmentService;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AppointmentServiceImpl implements IAppointmentService {

  private final IAppointmentRepository appointmentRepository;
  private final IDentistRepository dentistRepository;
  private final IPatientRepository patientRepository;
  private final AppointmentSearchQuery query;
  private final AppointmentScheduleValidator scheduleValidator;
  private final AppointmentScheduleGuard scheduleGuard;

  public AppointmentServiceImpl(
      IAppointmentRepository appointmentRepository,
      IDentistRepository dentistRepository,
      IPatientRepository patientRepository,
      AppointmentSearchQuery query,
      AppointmentScheduleValidator scheduleValidator,
      AppointmentScheduleGuard scheduleGuard) {
    this.appointmentRepository = appointmentRepository;
    this.dentistRepository = dentistRepository;
    this.patientRepository = patientRepository;
    this.query = query;
    this.scheduleValidator = scheduleValidator;
    this.scheduleGuard = scheduleGuard;
  }

  @Override
  @Transactional(isolation = Isolation.READ_COMMITTED)
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public AppointmentDTO save(AppointmentDTO appointmentDTO) {
    Patient patient =
        patientRepository
            .findById(appointmentDTO.getPatientId())
            .orElseThrow(
                () ->
                    new IllegalArgumentException(
                        "Paciente no encontrado con ID: " + appointmentDTO.getPatientId()));

    Dentist dentist =
        dentistRepository
            .findById(appointmentDTO.getDentistId())
            .orElseThrow(
                () ->
                    new IllegalArgumentException(
                        "Dentista no encontrado con ID: " + appointmentDTO.getDentistId()));

    Appointment appointment = new Appointment();
    appointment.setPatient(patient);
    appointment.setDentist(dentist);

    AppointmentScheduleValidator.ValidatedSchedule schedule =
        scheduleValidator.validateSchedule(
            appointmentDTO.getDate(), appointmentDTO.getTime(), null);

    appointment.setDate(schedule.date());
    appointment.setTime(schedule.time());
    appointment.setDescription(appointmentDTO.getDescription());

    if (appointmentDTO.getStatus() != null) {
      try {
        appointment.setStatus(AppointmentStatus.valueOf(appointmentDTO.getStatus()));
      } catch (IllegalArgumentException e) {
        appointment.setStatus(AppointmentStatus.SCHEDULED);
      }
    } else {
      appointment.setStatus(AppointmentStatus.SCHEDULED); // Default
    }

    if (appointment.getStatus() != AppointmentStatus.CANCELLED) {
      scheduleGuard.reserve(dentist.getId(), patient.getId(), schedule, null);
    }

    Appointment savedAppointment = appointmentRepository.save(appointment);
    return AppointmentResponseMapper.toDTO(savedAppointment);
  }

  @Override
  public Optional<AppointmentDTO> findById(Long id) {
    Optional<Appointment> appointment = appointmentRepository.findById(id);

    if (appointment.isPresent()) {
      return Optional.of(AppointmentResponseMapper.toDTO(appointment.get()));
    }
    return Optional.empty();
  }

  @Override
  @Transactional(isolation = Isolation.READ_COMMITTED)
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public AppointmentDTO update(AppointmentDTO appointmentDTO) throws ResourceNotFoundException {
    Appointment existing =
        scheduleGuard
            .lockAppointment(appointmentDTO.getId())
            .orElseThrow(() -> new ResourceNotFoundException("El ID no puede ser nulo"));

    Patient patient =
        patientRepository
            .findById(appointmentDTO.getPatientId())
            .orElseThrow(
                () ->
                    new ResourceNotFoundException(
                        "Paciente no encontrado con ID: " + appointmentDTO.getPatientId()));

    Dentist dentist =
        dentistRepository
            .findById(appointmentDTO.getDentistId())
            .orElseThrow(
                () ->
                    new ResourceNotFoundException(
                        "Dentista no encontrado con ID: " + appointmentDTO.getDentistId()));

    AppointmentScheduleValidator.ValidatedSchedule schedule =
        scheduleValidator.validateSchedule(
            appointmentDTO.getDate(), appointmentDTO.getTime(), existing);

    AppointmentStatus status = existing.getStatus();
    if (appointmentDTO.getStatus() != null) {
      try {
        status = AppointmentStatus.valueOf(appointmentDTO.getStatus());
      } catch (IllegalArgumentException e) {
        status = AppointmentStatus.SCHEDULED;
      }
    }

    // An active appointment that keeps its slot and participants adds no new reservation.
    boolean keepsReservation =
        existing.getStatus() != AppointmentStatus.CANCELLED
            && existing.getDate().equals(schedule.date())
            && existing.getTime().equals(schedule.time())
            && Objects.equals(existing.getDentist(), dentist)
            && Objects.equals(existing.getPatient(), patient);

    // Reserve before mutating the managed row: a query would otherwise flush it ahead of the locks.
    if (status != AppointmentStatus.CANCELLED && !keepsReservation) {
      scheduleGuard.reserve(dentist.getId(), patient.getId(), schedule, existing.getId());
    }

    existing.setPatient(patient);
    existing.setDentist(dentist);
    existing.setDate(schedule.date());
    existing.setTime(schedule.time());
    existing.setDescription(appointmentDTO.getDescription());
    existing.setStatus(status);

    appointmentRepository.save(existing);
    return AppointmentResponseMapper.toDTO(existing);
  }

  @Override
  @Transactional
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public Optional<AppointmentDTO> delete(Long id) throws ResourceNotFoundException {
    Optional<Appointment> appointment = appointmentRepository.findById(id);

    if (appointment.isPresent()) {
      AppointmentDTO appointmentDTO = AppointmentResponseMapper.toDTO(appointment.get());
      appointmentRepository.deleteById(id);
      return Optional.of(appointmentDTO);
    } else {
      throw new ResourceNotFoundException("No se encontró el turno con id: " + id);
    }
  }

  @Override
  @Transactional(isolation = Isolation.READ_COMMITTED)
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public AppointmentDTO updateStatus(Long id, AppointmentStatus status)
      throws ResourceNotFoundException {
    Appointment appointment =
        scheduleGuard
            .lockAppointment(id)
            .orElseThrow(
                () -> new ResourceNotFoundException("No se encontró el turno con id: " + id));
    if (!appointment.getStatus().canTransitionTo(status)) {
      throw new InvalidStatusTransitionException(appointment.getStatus(), status);
    }
    appointment.setStatus(status);
    Appointment saved = appointmentRepository.save(appointment);
    return AppointmentResponseMapper.toDTO(saved);
  }

  @Override
  public List<AppointmentDTO> findAll() {
    List<Appointment> appointments = appointmentRepository.findAll();
    return AppointmentResponseMapper.toDTOs(appointments);
  }

  @Override
  public List<AppointmentDTO> findAllForCurrentUser(String email, Role role) {
    List<Appointment> appointments;

    if (role == Role.PATIENT) {
      Patient patient =
          patientRepository.findByEmail(email).orElseThrow(StalePrincipalException::new);
      appointments = appointmentRepository.findByPatient_Id(patient.getId());
    } else if (role == Role.DENTIST) {
      Dentist dentist =
          dentistRepository.findByEmail(email).orElseThrow(StalePrincipalException::new);
      appointments = appointmentRepository.findByDentist_Id(dentist.getId());
    } else if (role == Role.ADMIN) {
      appointments = appointmentRepository.findAll();
    } else {
      // Fail-safe: un rol nulo/desconocido NO hereda el alcance global de ADMIN.
      throw new InvalidPrincipalRoleException();
    }

    return AppointmentResponseMapper.toDTOs(appointments);
  }

  @Override
  public Page<AppointmentDTO> searchAppointments(
      String patient,
      String dentist,
      AppointmentStatus status,
      LocalDate fromDate,
      LocalDate toDate,
      Pageable pageable) {
    return query
        .find(patient, dentist, status, fromDate, toDate, pageable)
        .map(AppointmentResponseMapper::toDTO);
  }
}
