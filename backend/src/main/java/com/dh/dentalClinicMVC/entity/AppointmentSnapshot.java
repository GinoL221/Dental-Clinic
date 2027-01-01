package com.dh.dentalClinicMVC.entity;

import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import java.time.LocalDate;
import java.time.LocalTime;
import lombok.EqualsAndHashCode;
import lombok.Getter;

@Embeddable
@Getter
@EqualsAndHashCode
public class AppointmentSnapshot {
  @Enumerated(EnumType.STRING)
  private AppointmentStatus status;

  private Long dentistId;
  private Long patientId;
  private LocalDate date;
  private LocalTime time;
  private Integer durationMinutes;
  private Long treatmentId;
  private String treatmentName;

  protected AppointmentSnapshot() {}

  public static AppointmentSnapshot from(Appointment appointment) {
    AppointmentSnapshot snapshot = new AppointmentSnapshot();
    snapshot.status = appointment.getStatus();
    snapshot.dentistId = appointment.getDentist() == null ? null : appointment.getDentist().getId();
    snapshot.patientId = appointment.getPatient() == null ? null : appointment.getPatient().getId();
    snapshot.date = appointment.getDate();
    snapshot.time = appointment.getTime();
    snapshot.durationMinutes = appointment.getDurationMinutes();
    snapshot.treatmentId =
        appointment.getTreatment() == null ? null : appointment.getTreatment().getId();
    snapshot.treatmentName = appointment.getTreatmentName();
    return snapshot;
  }
}
