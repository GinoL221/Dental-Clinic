package com.dh.dentalClinicMVC.service;

import com.dh.dentalClinicMVC.dto.AppointmentDTO;
import com.dh.dentalClinicMVC.entity.AppointmentEvent.Channel;
import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.function.Consumer;
import org.jspecify.annotations.Nullable;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

public interface IAppointmentService {
  AppointmentDTO save(AppointmentDTO appointmentDTO) throws ResourceNotFoundException;

  /**
   * Books for a patient who asked staff through {@code channel}. The caller has already checked who
   * the patient is.
   */
  AppointmentDTO saveRequestedByPatient(
      AppointmentDTO appointmentDTO, Channel channel, Consumer<LocalDateTime> confirm)
      throws ResourceNotFoundException;

  Optional<AppointmentDTO> findById(Long id);

  AppointmentDTO update(AppointmentDTO appointmentDTO) throws ResourceNotFoundException;

  Optional<AppointmentDTO> delete(Long id) throws ResourceNotFoundException;

  List<AppointmentDTO> findAll();

  List<AppointmentDTO> findAllForCurrentUser(String email, Role role);

  Page<AppointmentDTO> searchAppointments(
      @Nullable String patient,
      @Nullable String dentist,
      @Nullable AppointmentStatus status,
      @Nullable LocalDate fromDate,
      @Nullable LocalDate toDate,
      Pageable pageable);

  AppointmentDTO updateStatus(Long id, AppointmentStatus status) throws ResourceNotFoundException;

  /**
   * Cancels a patient's own scheduled appointment, at least 60 minutes before it starts, under lock
   * and evicts dashboard metrics.
   */
  AppointmentDTO cancelOwn(String patientEmail, Long id) throws ResourceNotFoundException;
}
