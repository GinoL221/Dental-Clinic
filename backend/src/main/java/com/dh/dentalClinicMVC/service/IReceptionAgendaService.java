package com.dh.dentalClinicMVC.service;

import com.dh.dentalClinicMVC.dto.ReceptionAgendaDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientAppointmentsDTO;
import java.time.LocalDate;
import org.jspecify.annotations.Nullable;

/** What reception may read about appointments (REC-07). It changes nothing. */
public interface IReceptionAgendaService {

  /** The agenda of a day, today when none is given; a past day is rejected. */
  ReceptionAgendaDTO agenda(@Nullable LocalDate date);

  /** Requires a live identification of the patient by that same account (REC-09). */
  ReceptionPatientAppointmentsDTO upcoming(Long accountId, Long patientId);
}
