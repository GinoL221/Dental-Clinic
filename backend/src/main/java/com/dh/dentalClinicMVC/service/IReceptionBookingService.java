package com.dh.dentalClinicMVC.service;

import com.dh.dentalClinicMVC.dto.ReceptionBookingRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionSlotsDTO;
import com.dh.dentalClinicMVC.dto.ReceptionTreatmentDTO;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import org.jspecify.annotations.Nullable;

/** Bookings reception makes for the patient it has just identified (REC-14, REC-16). */
public interface IReceptionBookingService {

  enum Period {
    MORNING,
    AFTERNOON
  }

  /** What to look for. {@code after} skips the starts of the first day up to that time. */
  record SlotSearch(
      Long treatmentId,
      @Nullable Long dentistId,
      @Nullable LocalDate from,
      @Nullable LocalTime after,
      @Nullable Period period) {}

  List<ReceptionTreatmentDTO> treatments();

  ReceptionSlotsDTO slots(Long accountId, Long patientId, SlotSearch search)
      throws ResourceNotFoundException;

  /** Returns the id of the new appointment. */
  Long book(Long accountId, Long patientId, ReceptionBookingRequestDTO request)
      throws ResourceNotFoundException;
}
