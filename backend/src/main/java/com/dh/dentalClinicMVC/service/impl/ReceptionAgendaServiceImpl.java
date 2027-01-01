package com.dh.dentalClinicMVC.service.impl;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.dto.ReceptionAgendaDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientAppointmentsDTO;
import com.dh.dentalClinicMVC.dto.ReceptionText;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.exception.IdentificationRequiredException;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.repository.IReceptionIdentificationRepository;
import com.dh.dentalClinicMVC.service.IReceptionAgendaService;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ReceptionAgendaServiceImpl implements IReceptionAgendaService {

  private final IAppointmentRepository appointmentRepository;
  private final IPatientRepository patientRepository;
  private final IReceptionIdentificationRepository identificationRepository;
  private final ClinicClock clinicClock;

  public ReceptionAgendaServiceImpl(
      IAppointmentRepository appointmentRepository,
      IPatientRepository patientRepository,
      IReceptionIdentificationRepository identificationRepository,
      ClinicClock clinicClock) {
    this.appointmentRepository = appointmentRepository;
    this.patientRepository = patientRepository;
    this.identificationRepository = identificationRepository;
    this.clinicClock = clinicClock;
  }

  @Override
  @Transactional(readOnly = true)
  public ReceptionAgendaDTO agenda(@Nullable LocalDate date) {
    LocalDate today = clinicClock.now().toLocalDate();
    LocalDate day = date == null ? today : date;
    if (day.isBefore(today)) {
      throw new IllegalArgumentException("La agenda se consulta desde hoy en adelante");
    }
    return new ReceptionAgendaDTO(day, appointmentRepository.findReceptionAgenda(day));
  }

  @Override
  @Transactional(readOnly = true)
  public ReceptionPatientAppointmentsDTO upcoming(Long accountId, Long patientId) {
    LocalDateTime now = clinicClock.now();
    LocalDateTime expiresAt =
        identificationRepository
            .findLiveExpiry(accountId, patientId, now)
            .orElseThrow(IdentificationRequiredException::new);
    Patient patient =
        patientRepository.findById(patientId).orElseThrow(IdentificationRequiredException::new);
    return new ReceptionPatientAppointmentsDTO(
        patient.getFirstName(),
        patient.getLastName(),
        ReceptionText.maskDni(patient.getCardIdentity()),
        expiresAt.toLocalTime(),
        // Rounded up, so that a live identification never reports zero.
        Duration.between(now, expiresAt).plusNanos(999_999_999).toSeconds(),
        appointmentRepository.findUpcomingForReception(
            patientId, now.toLocalDate(), now.toLocalTime()));
  }
}
