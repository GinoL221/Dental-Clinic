package com.dh.dentalClinicMVC.exception;

/** The account has no live identification of the patient. An unknown patient is not told apart. */
public class IdentificationRequiredException extends RuntimeException {
  public IdentificationRequiredException() {
    super("Confirmá la identidad del paciente para ver sus turnos");
  }
}
