package com.dh.dentalClinicMVC.service.impl;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.dto.AppointmentDTO;
import com.dh.dentalClinicMVC.dto.ReceptionBookingRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionSlotsDTO;
import com.dh.dentalClinicMVC.dto.ReceptionTreatmentDTO;
import com.dh.dentalClinicMVC.dto.TreatmentResponseDTO;
import com.dh.dentalClinicMVC.dto.TreatmentResponseMapper;
import com.dh.dentalClinicMVC.entity.AppointmentEvent.Channel;
import com.dh.dentalClinicMVC.entity.AppointmentInterval;
import com.dh.dentalClinicMVC.entity.BusyInterval;
import com.dh.dentalClinicMVC.exception.IdentificationRequiredException;
import com.dh.dentalClinicMVC.exception.LateNoticeRequiredException;
import com.dh.dentalClinicMVC.exception.ResourceInUseException;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IReceptionIdentificationRepository;
import com.dh.dentalClinicMVC.repository.ITreatmentRepository;
import com.dh.dentalClinicMVC.service.IAppointmentService;
import com.dh.dentalClinicMVC.service.IReceptionBookingService;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ReceptionBookingServiceImpl implements IReceptionBookingService {

  private static final int OPTIONS = 3;
  private static final int SEARCH_DAYS = 30;
  private static final LocalTime AFTERNOON_START = LocalTime.of(13, 0);
  private static final Duration LATE_NOTICE = Duration.ofMinutes(60);

  private final IAppointmentService appointmentService;
  private final IAppointmentRepository appointmentRepository;
  private final ITreatmentRepository treatmentRepository;
  private final IReceptionIdentificationRepository identificationRepository;
  private final ClinicClock clinicClock;

  public ReceptionBookingServiceImpl(
      IAppointmentService appointmentService,
      IAppointmentRepository appointmentRepository,
      ITreatmentRepository treatmentRepository,
      IReceptionIdentificationRepository identificationRepository,
      ClinicClock clinicClock) {
    this.appointmentService = appointmentService;
    this.appointmentRepository = appointmentRepository;
    this.treatmentRepository = treatmentRepository;
    this.identificationRepository = identificationRepository;
    this.clinicClock = clinicClock;
  }

  @Override
  @Transactional(readOnly = true)
  public List<ReceptionTreatmentDTO> treatments() {
    return treatmentRepository.findCatalogue().stream()
        .map(TreatmentResponseMapper::toDTO)
        .filter(ReceptionBookingServiceImpl::isBookable)
        .map(
            t ->
                new ReceptionTreatmentDTO(
                    t.id(), t.name(), t.specialty(), t.durations().getFirst(), t.dentists()))
        .toList();
  }

  /** With several durations the dentist decides, never reception (DEC-09a). */
  private static boolean isBookable(TreatmentResponseDTO treatment) {
    return treatment.active()
        && treatment.directBooking()
        && treatment.durations().size() == 1
        && !treatment.dentists().isEmpty();
  }

  @Override
  @Transactional(readOnly = true)
  public ReceptionSlotsDTO slots(Long accountId, Long patientId, SlotSearch search)
      throws ResourceNotFoundException {
    LocalDateTime now = clinicClock.now();
    requireIdentification(accountId, patientId, now);
    LocalDate first = search.from() == null ? now.toLocalDate() : search.from();
    if (first.isBefore(now.toLocalDate())) {
      throw new IllegalArgumentException("Buscá horarios desde hoy en adelante");
    }

    TreatmentResponseDTO treatment =
        treatmentRepository
            .findById(search.treatmentId())
            .map(TreatmentResponseMapper::toDTO)
            .orElseThrow(
                () ->
                    new ResourceNotFoundException(
                        "Prestación no encontrada con id: " + search.treatmentId()));
    if (!isBookable(treatment)) {
      throw new ResourceInUseException(
          "Recepción no puede reservar esta prestación. Elegí otra o consultá con administración.");
    }
    List<TreatmentResponseDTO.DentistRef> dentists =
        treatment.dentists().stream()
            .filter(d -> search.dentistId() == null || search.dentistId().equals(d.id()))
            .sorted(
                Comparator.comparing(TreatmentResponseDTO.DentistRef::lastName)
                    .thenComparing(TreatmentResponseDTO.DentistRef::firstName)
                    .thenComparing(TreatmentResponseDTO.DentistRef::id))
            .toList();
    if (dentists.isEmpty()) {
      throw new ResourceInUseException("Ese profesional no realiza esta prestación. Elegí otro.");
    }

    int duration = treatment.durations().getFirst();
    LocalDate last = first.plusDays(SEARCH_DAYS);
    List<BusyInterval> busy =
        appointmentRepository.findBusyIntervals(
            dentists.stream().map(TreatmentResponseDTO.DentistRef::id).toList(),
            patientId,
            first,
            last);
    LocalDateTime earliest = now;
    if (search.after() != null && first.atTime(search.after()).plusNanos(1).isAfter(now)) {
      earliest = first.atTime(search.after()).plusNanos(1);
    }

    List<ReceptionSlotsDTO.Option> options = new ArrayList<>();
    for (LocalDate day = first;
        !day.isAfter(last) && options.size() < OPTIONS;
        day = day.plusDays(1)) {
      addFreeStarts(
          options, day, earliest, now, duration, search.period(), dentists, busy, patientId);
    }
    return new ReceptionSlotsDTO(duration, last, options);
  }

  private static void addFreeStarts(
      List<ReceptionSlotsDTO.Option> options,
      LocalDate day,
      LocalDateTime earliest,
      LocalDateTime now,
      int duration,
      @Nullable Period period,
      List<TreatmentResponseDTO.DentistRef> dentists,
      List<BusyInterval> busy,
      Long patientId) {
    if (AppointmentScheduleValidator.isWeekend(day)) {
      return;
    }
    List<BusyInterval> today = busy.stream().filter(b -> b.date().equals(day)).toList();
    LocalTime latest = AppointmentScheduleValidator.latestStart(duration);
    for (LocalTime time = AppointmentScheduleValidator.FIRST_START;
        !time.isAfter(latest) && options.size() < OPTIONS;
        time = time.plus(AppointmentScheduleValidator.SLOT_STEP)) {
      boolean afternoon = !time.isBefore(AFTERNOON_START);
      if (day.atTime(time).isBefore(earliest)
          || (period == Period.MORNING && afternoon)
          || (period == Period.AFTERNOON && !afternoon)) {
        continue;
      }
      AppointmentInterval wanted = new AppointmentInterval(time, duration);
      List<BusyInterval> clashes =
          today.stream()
              .filter(b -> wanted.overlaps(new AppointmentInterval(b.time(), b.durationMinutes())))
              .toList();
      if (clashes.stream().anyMatch(b -> patientId.equals(b.patientId()))) {
        continue;
      }
      List<TreatmentResponseDTO.DentistRef> free =
          dentists.stream()
              .filter(d -> clashes.stream().noneMatch(b -> b.dentistId().equals(d.id())))
              .toList();
      if (!free.isEmpty()) {
        options.add(
            new ReceptionSlotsDTO.Option(day, time, needsNotice(day.atTime(time), now), free));
      }
    }
  }

  @Override
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Long book(Long accountId, Long patientId, ReceptionBookingRequestDTO request)
      throws ResourceNotFoundException {
    LocalDateTime now = clinicClock.now();
    requireIdentification(accountId, patientId, now);
    LocalDateTime start = request.date().atTime(request.time());
    // A start that already passed is rejected by the schedule rules below.
    if (!start.isBefore(now)
        && needsNotice(start, now)
        && !Boolean.TRUE.equals(request.lateNoticeGiven())) {
      throw new LateNoticeRequiredException();
    }
    AppointmentDTO booking =
        AppointmentDTO.builder()
            .treatmentId(request.treatmentId())
            .dentistId(request.dentistId())
            .patientId(patientId)
            .date(request.date().toString())
            .time(request.time().format(DateTimeFormatter.ofPattern("HH:mm")))
            .build();
    return appointmentService
        .saveRequestedByPatient(booking, Channel.valueOf(request.channel().name()))
        .getId();
  }

  private void requireIdentification(Long accountId, Long patientId, LocalDateTime now) {
    if (identificationRepository.findLiveExpiry(accountId, patientId, now).isEmpty()) {
      throw new IdentificationRequiredException();
    }
  }

  private static boolean needsNotice(LocalDateTime start, LocalDateTime now) {
    return now.isAfter(start.minus(LATE_NOTICE));
  }
}
