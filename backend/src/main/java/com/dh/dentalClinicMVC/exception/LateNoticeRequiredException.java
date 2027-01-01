package com.dh.dentalClinicMVC.exception;

/** The appointment starts too soon to book it without telling the patient what that means. */
public class LateNoticeRequiredException extends RuntimeException {
  public LateNoticeRequiredException() {
    super(
        "Faltan menos de 60 minutos para ese turno."
            + " Avisale al paciente que después solo administración podrá cambiarlo o cancelarlo.");
  }
}
