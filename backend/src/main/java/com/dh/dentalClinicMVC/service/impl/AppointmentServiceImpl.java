package com.dh.dentalClinicMVC.service.impl;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.configuration.DemoModePolicy;
import com.dh.dentalClinicMVC.dto.AppointmentDTO;
import com.dh.dentalClinicMVC.dto.AppointmentResponseMapper;
import com.dh.dentalClinicMVC.entity.Appointment;
import com.dh.dentalClinicMVC.entity.AppointmentEvent.Action;
import com.dh.dentalClinicMVC.entity.AppointmentEvent.Channel;
import com.dh.dentalClinicMVC.entity.AppointmentSnapshot;
import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.Treatment;
import com.dh.dentalClinicMVC.exception.IdentificationRequiredException;
import com.dh.dentalClinicMVC.exception.InvalidPrincipalRoleException;
import com.dh.dentalClinicMVC.exception.InvalidStatusTransitionException;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import com.dh.dentalClinicMVC.exception.StalePrincipalException;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.service.IAppointmentService;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Consumer;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AppointmentServiceImpl implements IAppointmentService {

  private static final Logger log = LoggerFactory.getLogger(AppointmentServiceImpl.class);
  private static final Duration OWN_CANCELLATION_NOTICE = Duration.ofMinutes(60);

  private final IAppointmentRepository appointmentRepository;
  private final IDentistRepository dentistRepository;
  private final IPatientRepository patientRepository;
  private final AppointmentSearchQuery query;
  private final AppointmentScheduleValidator scheduleValidator;
  private final AppointmentScheduleGuard scheduleGuard;
  private final ClinicClock clinicClock;
  private final DemoModePolicy demoModePolicy;
  private final AppointmentEventRecorder eventRecorder;

  public AppointmentServiceImpl(
      IAppointmentRepository appointmentRepository,
      IDentistRepository dentistRepository,
      IPatientRepository patientRepository,
      AppointmentSearchQuery query,
      AppointmentScheduleValidator scheduleValidator,
      AppointmentScheduleGuard scheduleGuard,
      ClinicClock clinicClock,
      DemoModePolicy demoModePolicy,
      AppointmentEventRecorder eventRecorder) {
    this.appointmentRepository = appointmentRepository;
    this.dentistRepository = dentistRepository;
    this.patientRepository = patientRepository;
    this.query = query;
    this.scheduleValidator = scheduleValidator;
    this.scheduleGuard = scheduleGuard;
    this.clinicClock = clinicClock;
    this.demoModePolicy = demoModePolicy;
    this.eventRecorder = eventRecorder;
  }

  @Override
  @Transactional(isolation = Isolation.READ_COMMITTED)
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public AppointmentDTO save(AppointmentDTO appointmentDTO) throws ResourceNotFoundException {
    return create(appointmentDTO, AppointmentServiceImpl::currentBookingRole, null, null);
  }

  @Override
  @Transactional(isolation = Isolation.READ_COMMITTED)
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public AppointmentDTO saveRequestedByPatient(
      AppointmentDTO appointmentDTO, Channel channel, Consumer<LocalDateTime> confirm)
      throws ResourceNotFoundException {
    return create(appointmentDTO, () -> Role.RECEPTIONIST, channel, confirm);
  }

  private AppointmentDTO create(
      AppointmentDTO appointmentDTO,
      Supplier<Role> bookingRole,
      @Nullable Channel channel,
      @Nullable Consumer<LocalDateTime> confirm)
      throws ResourceNotFoundException {
    if (appointmentDTO.getTreatmentId() == null) {
      throw new IllegalArgumentException("Elegí una prestación para reservar el turno.");
    }
    Role role = bookingRole.get();
    demoModePolicy.requireAllowedAppointmentReason(appointmentDTO.getDescription(), null);

    Patient patient =
        patientRepository
            .findById(appointmentDTO.getPatientId())
            .orElseThrow(
                () ->
                    confirm != null
                        ? new IdentificationRequiredException()
                        : new IllegalArgumentException(
                            "Paciente no encontrado con ID: " + appointmentDTO.getPatientId()));

    Dentist dentist =
        dentistRepository
            .findById(appointmentDTO.getDentistId())
            .orElseThrow(
                () ->
                    new IllegalArgumentException(
                        "Dentista no encontrado con ID: " + appointmentDTO.getDentistId()));

    // Catalogue assignment writers take the dentist lock before the treatment lock too.
    // Reset takes appointments and users first, then catalogue rows, preserving this order.
    scheduleGuard.lockParticipants(dentist.getId(), patient.getId());
    Treatment treatment = scheduleGuard.lockTreatment(appointmentDTO.getTreatmentId());
    int duration =
        scheduleGuard.validateTreatment(
            treatment, dentist.getId(), role, appointmentDTO.getDurationMinutes());

    Appointment appointment = new Appointment();
    appointment.setTreatment(treatment);
    appointment.setTreatmentName(treatment.getName());
    appointment.setDurationMinutes(duration);
    appointment.setPatient(patient);
    appointment.setDentist(dentist);

    AppointmentScheduleValidator.ValidatedSchedule schedule =
        scheduleValidator.validateSchedule(
            appointmentDTO.getDate(), appointmentDTO.getTime(), null, duration);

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
      scheduleGuard.reserveLocked(dentist.getId(), patient.getId(), schedule, duration, null);
    }
    if (appointment.getStatus() == AppointmentStatus.IN_PROGRESS && dentist.getId() != null) {
      scheduleGuard.ensureSingleInProgress(dentist.getId(), null);
    }

    if (confirm != null) {
      confirm.accept(schedule.date().atTime(schedule.time()));
    }
    Appointment savedAppointment = appointmentRepository.save(appointment);
    eventRecorder.record(
        savedAppointment.getId(),
        Action.CREATED,
        null,
        AppointmentSnapshot.from(savedAppointment),
        false,
        channel);
    return AppointmentResponseMapper.toDTO(savedAppointment);
  }

  private static Role currentBookingRole() {
    var authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication == null || !authentication.isAuthenticated()) {
      throw new InvalidPrincipalRoleException();
    }
    var roles =
        authentication.getAuthorities().stream().map(a -> a.getAuthority()).distinct().toList();
    if (roles.size() != 1) {
      throw new InvalidPrincipalRoleException();
    }
    return switch (roles.get(0)) {
      case "ROLE_ADMIN" -> Role.ADMIN;
      case "ROLE_DENTIST" -> Role.DENTIST;
      case "ROLE_PATIENT" -> Role.PATIENT;
      default -> throw new InvalidPrincipalRoleException();
    };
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
    if (appointmentDTO.getStatus() != null
        && !appointmentDTO.getStatus().equals(existing.getStatus().name())) {
      throw new IllegalArgumentException(
          "El estado del turno se cambia con la acción de cambio de estado.");
    }

    demoModePolicy.requireAllowedAppointmentReason(
        appointmentDTO.getDescription(), existing.getDescription());

    Role role = currentBookingRole();
    if (role == Role.DENTIST) {
      var auth = SecurityContextHolder.getContext().getAuthentication();
      Dentist actor =
          dentistRepository.findByEmail(auth.getName()).orElseThrow(StalePrincipalException::new);
      if (!Objects.equals(existing.getDentist().getId(), actor.getId())
          || !Objects.equals(appointmentDTO.getDentistId(), actor.getId())) {
        throw new AccessDeniedException("No tienes permisos para realizar esta acción");
      }
    } else if (role != Role.ADMIN) {
      throw new InvalidPrincipalRoleException();
    }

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

    Treatment storedTreatment = existing.getTreatment();
    Long storedId = storedTreatment == null ? null : storedTreatment.getId();
    Long requestedId = appointmentDTO.getTreatmentId();
    Integer requestedDuration = appointmentDTO.getDurationMinutes();
    if (requestedId == null
        && requestedDuration != null
        && requestedDuration != existing.getDurationMinutes()) {
      throw new IllegalArgumentException("Elegí una prestación para cambiar la duración.");
    }
    boolean newChoice =
        requestedId != null
            && (!Objects.equals(requestedId, storedId)
                || (requestedDuration != null
                    && requestedDuration != existing.getDurationMinutes()));
    boolean sameParticipants =
        Objects.equals(existing.getDentist(), dentist)
            && Objects.equals(existing.getPatient(), patient);
    boolean keepsReservation =
        !newChoice
            && sameParticipants
            && AppointmentScheduleValidator.keepsSchedule(
                appointmentDTO.getDate(), appointmentDTO.getTime(), existing);
    if (existing.getStatus() == AppointmentStatus.IN_PROGRESS && !keepsReservation) {
      throw new InvalidStatusTransitionException(
          "El turno está en curso: solo se puede modificar el motivo");
    }
    if (storedTreatment == null && requestedId == null && !keepsReservation) {
      throw new IllegalArgumentException("Elegí una prestación para modificar el turno.");
    }

    Treatment selected = storedTreatment;
    int duration = existing.getDurationMinutes();
    String treatmentName = existing.getTreatmentName();
    if (!keepsReservation) {
      scheduleGuard.lockParticipants(dentist.getId(), patient.getId());
      if (newChoice) {
        selected = scheduleGuard.lockTreatment(requestedId);
        duration =
            scheduleGuard.validateTreatment(selected, dentist.getId(), role, requestedDuration);
        treatmentName = selected.getName();
      } else if (!Objects.equals(existing.getDentist(), dentist) && storedTreatment != null) {
        selected = scheduleGuard.lockTreatment(storedId);
        scheduleGuard.requireEnabled(selected, dentist.getId());
      }
    }
    AppointmentScheduleValidator.ValidatedSchedule schedule =
        keepsReservation
            ? new AppointmentScheduleValidator.ValidatedSchedule(
                existing.getDate(), existing.getTime())
            : scheduleValidator.validateSchedule(
                appointmentDTO.getDate(),
                appointmentDTO.getTime(),
                newChoice ? null : existing,
                duration);
    // Do not mutate the managed row until every lock and validation has succeeded.
    if (!keepsReservation) {
      scheduleGuard.reserveLocked(
          dentist.getId(), patient.getId(), schedule, duration, existing.getId());
    }
    AppointmentSnapshot oldSnapshot = AppointmentSnapshot.from(existing);
    String oldReason = existing.getDescription();
    existing.setTreatment(selected);
    existing.setTreatmentName(treatmentName);
    existing.setDurationMinutes(duration);
    existing.setPatient(patient);
    existing.setDentist(dentist);
    existing.setDate(schedule.date());
    existing.setTime(schedule.time());
    String newReason = appointmentDTO.getDescription();
    boolean reasonChanged =
        !Objects.equals(oldReason == null ? "" : oldReason, newReason == null ? "" : newReason);
    // No reason and an empty one mean the same: keep what is stored.
    existing.setDescription(reasonChanged ? newReason : oldReason);

    appointmentRepository.save(existing);
    AppointmentSnapshot newSnapshot = AppointmentSnapshot.from(existing);
    if (reasonChanged || !oldSnapshot.equals(newSnapshot)) {
      eventRecorder.record(
          existing.getId(), Action.UPDATED, oldSnapshot, newSnapshot, reasonChanged);
    }
    return AppointmentResponseMapper.toDTO(existing);
  }

  @Override
  @Transactional(isolation = Isolation.READ_COMMITTED)
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public Optional<AppointmentDTO> delete(Long id) throws ResourceNotFoundException {
    Optional<Appointment> appointment = scheduleGuard.lockAppointment(id);

    if (appointment.isPresent()) {
      AppointmentDTO appointmentDTO = AppointmentResponseMapper.toDTO(appointment.get());
      AppointmentSnapshot oldSnapshot = AppointmentSnapshot.from(appointment.get());
      appointmentRepository.deleteById(id);
      eventRecorder.record(id, Action.DELETED, oldSnapshot, null, false);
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
    if (status == AppointmentStatus.IN_PROGRESS
        && appointment.getStatus() != AppointmentStatus.IN_PROGRESS) {
      Dentist dentist = appointment.getDentist();
      if (dentist != null && dentist.getId() != null) {
        scheduleGuard.ensureSingleInProgress(dentist.getId(), appointment.getId());
      }
    }
    AppointmentSnapshot oldSnapshot = AppointmentSnapshot.from(appointment);
    boolean changed = appointment.getStatus() != status;
    appointment.setStatus(status);
    Appointment saved = appointmentRepository.save(appointment);
    if (changed) {
      eventRecorder.record(
          id,
          status == AppointmentStatus.CANCELLED ? Action.CANCELLED : Action.STATUS_CHANGED,
          oldSnapshot,
          AppointmentSnapshot.from(saved),
          false);
    }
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

    LocalDateTime start = appointment.getDate().atTime(appointment.getTime());
    LocalDateTime now = clinicClock.now();
    if (!start.isAfter(now)) {
      throw new InvalidStatusTransitionException("Solo se pueden cancelar turnos futuros");
    }
    if (now.isAfter(start.minus(OWN_CANCELLATION_NOTICE))) {
      throw new InvalidStatusTransitionException(
          "Falta menos de una hora para el turno: ya no podés cancelarlo desde la web."
              + " Comunicate con la clínica.");
    }

    AppointmentSnapshot oldSnapshot = AppointmentSnapshot.from(appointment);
    appointment.setStatus(AppointmentStatus.CANCELLED);
    Appointment saved = appointmentRepository.save(appointment);
    eventRecorder.record(id, Action.CANCELLED, oldSnapshot, AppointmentSnapshot.from(saved), false);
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
