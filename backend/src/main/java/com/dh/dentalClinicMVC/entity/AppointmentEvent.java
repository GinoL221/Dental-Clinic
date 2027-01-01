package com.dh.dentalClinicMVC.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;
import lombok.Getter;
import org.hibernate.annotations.EmbeddedColumnNaming;
import org.hibernate.annotations.Immutable;
import org.jspecify.annotations.Nullable;

/**
 * One operation on an appointment. There are no foreign keys, so the event outlives the appointment
 * and the accounts it names. The requester and the channel are known for the patient's own
 * operations and for the bookings reception makes; other staff screens do not ask.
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
    ONLINE,
    PHONE,
    COUNTER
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
      @Nullable Channel channel,
      boolean reasonChanged,
      AppointmentSnapshot oldSnapshot,
      AppointmentSnapshot newSnapshot) {
    this.appointmentId = appointmentId;
    this.occurredAt = occurredAt;
    this.action = action;
    this.actorUserId = actorUserId;
    this.actorEmail = actorEmail;
    this.actorRole = actorRole;
    // A known channel means the patient asked; nobody else can (REC-13).
    this.requestedBy = channel == null ? null : Requester.PATIENT;
    this.channel = channel;
    this.reasonChanged = reasonChanged;
    this.oldSnapshot = oldSnapshot;
    this.newSnapshot = newSnapshot;
  }
}
