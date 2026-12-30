package com.dh.dentalClinicMVC.entity;

public enum Role {
  ADMIN,
  DENTIST,
  PATIENT,
  RECEPTIONIST;

  /** Clinic staff: roles that updating a patient or a dentist can never assign. */
  public boolean isStaff() {
    return this == ADMIN || this == RECEPTIONIST;
  }
}
