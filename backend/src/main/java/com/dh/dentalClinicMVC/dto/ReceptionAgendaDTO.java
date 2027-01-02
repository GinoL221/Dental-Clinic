package com.dh.dentalClinicMVC.dto;

import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.fasterxml.jackson.annotation.JsonFormat;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import org.jspecify.annotations.Nullable;

/** The appointments of one day, without the visit reason or contact data. */
public record ReceptionAgendaDTO(LocalDate date, List<Item> appointments) {

  // Two records are called Item: without a name one replaces the other in the API document.
  @Schema(name = "ReceptionAgendaItem")
  public record Item(
      Long id,
      @JsonFormat(pattern = "HH:mm") LocalTime time,
      int durationMinutes,
      @Nullable String treatmentName,
      AppointmentStatus status,
      @Nullable String dentistFirstName,
      @Nullable String dentistLastName,
      @Nullable String patientFirstName,
      @Nullable String patientLastName) {

    @Override
    public String toString() {
      return "ReceptionAgendaDTO.Item[id=" + id + "]";
    }
  }
}
