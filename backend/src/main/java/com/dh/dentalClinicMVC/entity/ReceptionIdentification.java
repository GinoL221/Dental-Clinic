package com.dh.dentalClinicMVC.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import lombok.Getter;
import org.hibernate.annotations.Immutable;

/**
 * Proof that one account confirmed the identity of one patient (REC-09). It serves nobody else and
 * ends at {@code expiresAt}. Without foreign keys, a leftover row grants nothing: its patient no
 * longer exists.
 */
@Entity
@Immutable
@Getter
@Table(
    name = "reception_identifications",
    indexes =
        @Index(
            name = "idx_reception_identification_account_patient",
            columnList = "account_id, patient_id"))
public class ReceptionIdentification {

  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(name = "account_id", nullable = false)
  private Long accountId;

  @Column(name = "patient_id", nullable = false)
  private Long patientId;

  /** Clinic local time. */
  @Column(name = "expires_at", nullable = false)
  private LocalDateTime expiresAt;

  protected ReceptionIdentification() {}

  public ReceptionIdentification(Long accountId, Long patientId, LocalDateTime expiresAt) {
    this.accountId = accountId;
    this.patientId = patientId;
    this.expiresAt = expiresAt;
  }
}
