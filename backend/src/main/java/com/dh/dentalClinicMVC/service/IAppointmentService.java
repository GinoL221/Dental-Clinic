package com.dh.dentalClinicMVC.service;

import com.dh.dentalClinicMVC.dto.AppointmentDTO;
import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.exception.ResourceNotFoundException;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.jspecify.annotations.Nullable;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

public interface IAppointmentService {
  AppointmentDTO save(AppointmentDTO appointmentDTO) throws ResourceNotFoundException;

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

  /**
   * Free {@code HH:mm} starts, in order, on the half-hour grid for a dentist and the calling
   * patient. Read-only and advisory: booking revalidates.
   */
  List<String> findAvailableStarts(String patientEmail, Long dentistId, LocalDate date)
      throws ResourceNotFoundException;

  /**
   * Free {@code HH:mm} starts, in order, on the half-hour grid for a dentist and an optional
   * patient (for {@code ADMIN} and {@code DENTIST} scheduling). Read-only and advisory.
   */
  List<String> findAvailableStartsForStaff(Long dentistId, @Nullable Long patientId, LocalDate date)
      throws ResourceNotFoundException;

  AppointmentDTO updateStatus(Long id, AppointmentStatus status) throws ResourceNotFoundException;

  /**
   * Cancels a patient's own future scheduled appointment under lock and evicts dashboard metrics.
   */
  AppointmentDTO cancelOwn(String patientEmail, Long id) throws ResourceNotFoundException;
}
