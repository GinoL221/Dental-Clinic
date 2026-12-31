package com.dh.dentalClinicMVC.service.impl;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.configuration.DemoModePolicy;
import com.dh.dentalClinicMVC.dto.AppointmentDTO;
import com.dh.dentalClinicMVC.dto.AppointmentResponseMapper;
import com.dh.dentalClinicMVC.entity.Appointment;
import com.dh.dentalClinicMVC.entity.AppointmentInterval;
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
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AppointmentServiceImpl implements IAppointmentService {

  private static final Logger log = LoggerFactory.getLogger(AppointmentServiceImpl.class);
  private static final DateTimeFormatter START_FORMAT = DateTimeFormatter.ofPattern("HH:mm");

  private final IAppointmentRepository appointmentRepository;
  private final IDentistRepository dentistRepository;
  private final IPatientRepository patientRepository;
  private final AppointmentSearchQuery query;
  private final AppointmentScheduleValidator scheduleValidator;
  private final AppointmentScheduleGuard scheduleGuard;
  private final ClinicClock clinicClock;
  private final DemoModePolicy demoModePolicy;

  public AppointmentServiceImpl(
      IAppointmentRepository appointmentRepository,
      IDentistRepository dentistRepository,
      IPatientRepository patientRepository,
      AppointmentSearchQuery query,
      AppointmentScheduleValidator scheduleValidator,
      AppointmentScheduleGuard scheduleGuard,
      ClinicClock clinicClock,
      DemoModePolicy demoModePolicy) {
    this.appointmentRepository = appointmentRepository;
    this.dentistRepository = dentistRepository;
    this.patientRepository = patientRepository;
    this.query = query;
    this.scheduleValidator = scheduleValidator;
    this.scheduleGuard = scheduleGuard;
    this.clinicClock = clinicClock;
    this.demoModePolicy = demoModePolicy;
  }

  @Override
  @Transactional(isolation = Isolation.READ_COMMITTED)
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public AppointmentDTO save(AppointmentDTO appointmentDTO) {
    demoModePolicy.requireAllowedAppointmentReason(appointmentDTO.getDescription(), null);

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
      scheduleGuard.reserve(
          dentist.getId(),
          patient.getId(),
          schedule,
          AppointmentScheduleValidator.DEFAULT_DURATION_MINUTES,
          null);
    }
    if (appointment.getStatus() == AppointmentStatus.IN_PROGRESS && dentist.getId() != null) {
      scheduleGuard.ensureSingleInProgress(dentist.getId(), null);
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
    if (existing.getStatus().isTerminal()) {
      throw new InvalidStatusTransitionException(
          "Un turno completado o cancelado no se puede modificar");
    }

    demoModePolicy.requireAllowedAppointmentReason(
        appointmentDTO.getDescription(), existing.getDescription());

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

    // Keeping the slot and participants adds no new reservation, so no schedule rule applies.
    boolean keepsReservation =
        AppointmentScheduleValidator.keepsSchedule(
                appointmentDTO.getDate(), appointmentDTO.getTime(), existing)
            && Objects.equals(existing.getDentist(), dentist)
            && Objects.equals(existing.getPatient(), patient);
    if (existing.getStatus() == AppointmentStatus.IN_PROGRESS && !keepsReservation) {
      throw new InvalidStatusTransitionException(
          "El turno está en curso: solo se puede modificar el motivo");
    }

    AppointmentScheduleValidator.ValidatedSchedule schedule =
        keepsReservation
            ? new AppointmentScheduleValidator.ValidatedSchedule(
                existing.getDate(), existing.getTime())
            : scheduleValidator.validateSchedule(
                appointmentDTO.getDate(), appointmentDTO.getTime(), existing);

    AppointmentStatus status = existing.getStatus();
    if (appointmentDTO.getStatus() != null) {
      try {
        status = AppointmentStatus.valueOf(appointmentDTO.getStatus());
      } catch (IllegalArgumentException e) {
        status = AppointmentStatus.SCHEDULED;
      }
    }

    // Reserve before mutating the managed row: a query would otherwise flush it ahead of the locks.
    if (status != AppointmentStatus.CANCELLED && !keepsReservation) {
      scheduleGuard.reserve(
          dentist.getId(),
          patient.getId(),
          schedule,
          existing.getDurationMinutes(),
          existing.getId());
    }
    if (status == AppointmentStatus.IN_PROGRESS && dentist.getId() != null) {
      scheduleGuard.ensureSingleInProgress(dentist.getId(), existing.getId());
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
  @Transactional(readOnly = true)
  public List<String> findAvailableStarts(String patientEmail, Long dentistId, LocalDate date)
      throws ResourceNotFoundException {
    Patient patient =
        patientRepository.findByEmail(patientEmail).orElseThrow(StalePrincipalException::new);
    return findAvailableStartsForStaff(dentistId, patient.getId(), date);
  }

  @Override
  @Transactional(readOnly = true)
  public List<String> findAvailableStartsForStaff(Long dentistId, Long patientId, LocalDate date)
      throws ResourceNotFoundException {
    if (!dentistRepository.existsById(dentistId)) {
      throw new ResourceNotFoundException("Dentista no encontrado con ID: " + dentistId);
    }

    LocalDateTime now = clinicClock.now();
    if (date.isBefore(now.toLocalDate()) || AppointmentScheduleValidator.isWeekend(date)) {
      return List.of();
    }

    Stream<AppointmentInterval> dentistReserved =
        appointmentRepository.findActiveIntervalsByDentist(dentistId, date, null).stream();
    Stream<AppointmentInterval> patientReserved =
        patientId != null
            ? appointmentRepository.findActiveIntervalsByPatient(patientId, date, null).stream()
            : Stream.empty();
    List<AppointmentInterval> reserved = Stream.concat(dentistReserved, patientReserved).toList();

    int durationMinutes = AppointmentScheduleValidator.DEFAULT_DURATION_MINUTES;
    LocalTime latestStart = AppointmentScheduleValidator.latestStart(durationMinutes);
    return Stream.iterate(
            AppointmentScheduleValidator.FIRST_START,
            start -> !start.isAfter(latestStart),
            start -> start.plus(AppointmentScheduleValidator.SLOT_STEP))
        .filter(start -> !date.atTime(start).isBefore(now))
        .filter(
            start -> {
              AppointmentInterval candidate = new AppointmentInterval(start, durationMinutes);
              return reserved.stream().noneMatch(candidate::overlaps);
            })
        .map(START_FORMAT::format)
        .toList();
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
    if (status == AppointmentStatus.IN_PROGRESS
        && appointment.getStatus() != AppointmentStatus.IN_PROGRESS) {
      Dentist dentist = appointment.getDentist();
      if (dentist != null && dentist.getId() != null) {
        scheduleGuard.ensureSingleInProgress(dentist.getId(), appointment.getId());
      }
    }
    appointment.setStatus(status);
    Appointment saved = appointmentRepository.save(appointment);
    return AppointmentResponseMapper.toDTO(saved);
  }

  @Override
  @Transactional(isolation = Isolation.READ_COMMITTED)
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public AppointmentDTO cancelOwn(String patientEmail, Long id) throws ResourceNotFoundException {
    Patient patient =
        patientRepository.findByEmail(patientEmail).orElseThrow(StalePrincipalException::new);

    Appointment appointment =
        scheduleGuard
            .lockAppointment(id)
            .orElseThrow(
                () -> new ResourceNotFoundException("No se encontró el turno con id: " + id));

    if (appointment.getPatient() == null
        || !Objects.equals(appointment.getPatient().getId(), patient.getId())) {
      log.warn("IDOR attempt: patient {} tried to cancel appointment {}", patient.getId(), id);
      throw new AccessDeniedException("No tienes permisos para realizar esta acción");
    }

    if (appointment.getStatus() != AppointmentStatus.SCHEDULED) {
      throw new InvalidStatusTransitionException("Solo se pueden cancelar turnos programados");
    }

    if (!appointment.getDate().atTime(appointment.getTime()).isAfter(clinicClock.now())) {
      throw new InvalidStatusTransitionException("Solo se pueden cancelar turnos futuros");
    }

    appointment.setStatus(AppointmentStatus.CANCELLED);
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
