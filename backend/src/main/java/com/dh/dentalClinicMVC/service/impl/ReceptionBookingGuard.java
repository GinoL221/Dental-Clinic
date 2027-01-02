package com.dh.dentalClinicMVC.service.impl;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.exception.IdentificationRequiredException;
import com.dh.dentalClinicMVC.exception.LateNoticeRequiredException;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.repository.IReceptionIdentificationRepository;
import java.time.LocalDateTime;
import org.springframework.stereotype.Component;

@Component
public class ReceptionBookingGuard {
  private final IPatientRepository patients;
  private final IReceptionIdentificationRepository identifications;
  private final ClinicClock clock;

  public ReceptionBookingGuard(
      IPatientRepository patients,
      IReceptionIdentificationRepository identifications,
      ClinicClock clock) {
    this.patients = patients;
    this.identifications = identifications;
    this.clock = clock;
  }

  public void requireIdentification(Long accountId, Long patientId, LocalDateTime now) {
    if (!patients.existsById(patientId)
        || identifications.findLiveExpiry(accountId, patientId, now).isEmpty()) {
      throw new IdentificationRequiredException();
    }
  }

  public void confirm(Long accountId, Long patientId, LocalDateTime start, boolean noticeGiven) {
    LocalDateTime now = clock.now();
    requireIdentification(accountId, patientId, now);
    if (start.isBefore(now)) {
      throw new IllegalArgumentException("La hora seleccionada ya pasó");
    }
    if (needsNotice(start, now) && !noticeGiven) {
      throw new LateNoticeRequiredException();
    }
  }

  // REC-14: exactly one hour still allows self-service cancellation.
  static boolean needsNotice(LocalDateTime start, LocalDateTime now) {
    return now.isAfter(start.minusMinutes(60));
  }
}
