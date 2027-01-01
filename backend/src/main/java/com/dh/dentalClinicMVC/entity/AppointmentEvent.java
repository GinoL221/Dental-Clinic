package com.dh.dentalClinicMVC.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;
import lombok.Getter;
import org.hibernate.annotations.EmbeddedColumnNaming;
import org.hibernate.annotations.Immutable;

/**
 * One operation on an appointment. There are no foreign keys, so the event outlives the appointment
 * and the accounts it names. Staff screens do not ask who requested a change, so the requester and
 * the channel are only known for the patient's own operations.
 */
@Entity
@Immutable
@Getter
@Table(
    name = "appointment_events",
    indexes = @Index(name = "idx_appointment_event_appointment", columnList = "appointment_id"))
public class AppointmentEvent {
  public enum Action {
    CREATED,
    UPDATED,
    STATUS_CHANGED,
    CANCELLED,
    DELETED
  }

  public enum Requester {
    PATIENT
  }

  public enum Channel {
    ONLINE
  }

  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(nullable = false)
  private Long appointmentId;

  /** Clinic local time. */
  @Column(nullable = false)
  private LocalDateTime occurredAt;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Action action;

  private Long actorUserId;

  @Column(nullable = false)
  private String actorEmail;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Role actorRole;

  @Enumerated(EnumType.STRING)
  private Requester requestedBy;

  @Enumerated(EnumType.STRING)
  private Channel channel;

  @Column(nullable = false)
  // The text itself is not copied: it is the patient's own account of the visit.
  private boolean reasonChanged;

  @Embedded
  @EmbeddedColumnNaming("old_%s")
  private AppointmentSnapshot oldSnapshot;

  @Embedded
  @EmbeddedColumnNaming("new_%s")
  private AppointmentSnapshot newSnapshot;

  protected AppointmentEvent() {}

  public AppointmentEvent(
      Long appointmentId,
      LocalDateTime occurredAt,
      Action action,
      Long actorUserId,
      String actorEmail,
      Role actorRole,
      boolean reasonChanged,
      AppointmentSnapshot oldSnapshot,
      AppointmentSnapshot newSnapshot) {
    this.appointmentId = appointmentId;
    this.occurredAt = occurredAt;
    this.action = action;
    this.actorUserId = actorUserId;
    this.actorEmail = actorEmail;
    this.actorRole = actorRole;
    this.requestedBy = actorRole == Role.PATIENT ? Requester.PATIENT : null;
    this.channel = actorRole == Role.PATIENT ? Channel.ONLINE : null;
    this.reasonChanged = reasonChanged;
    this.oldSnapshot = oldSnapshot;
    this.newSnapshot = newSnapshot;
  }
}
