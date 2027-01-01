package com.dh.dentalClinicMVC.repository;

import com.dh.dentalClinicMVC.dto.ReceptionAgendaDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientAppointmentsDTO;
import com.dh.dentalClinicMVC.entity.Appointment;
import com.dh.dentalClinicMVC.entity.AppointmentInterval;
import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.dh.dentalClinicMVC.entity.BusyInterval;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Optional;
import org.jspecify.annotations.Nullable;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface IAppointmentRepository extends JpaRepository<Appointment, Long> {
  long countByDate(LocalDate date);

  // Row locks for AppointmentScheduleGuard. Native so that only the named row is locked, without
  // the joins that entity queries would add.
  @Query(value = "SELECT id FROM appointments WHERE id = :id FOR UPDATE", nativeQuery = true)
  Optional<Long> lockById(@Param("id") Long id);

  @Query(value = "SELECT id FROM users WHERE id = :id FOR UPDATE", nativeQuery = true)
  Optional<Long> lockUserById(@Param("id") Long id);

  // Intervals that occupy a day; every status except CANCELLED holds its slot.
  @Query(
      "SELECT new com.dh.dentalClinicMVC.entity.AppointmentInterval(a.time, a.durationMinutes) "
          + "FROM Appointment a "
          + "WHERE a.dentist.id = :dentistId AND a.date = :date "
          + "AND a.status <> com.dh.dentalClinicMVC.entity.AppointmentStatus.CANCELLED "
          + "AND (:excludedId IS NULL OR a.id <> :excludedId)")
  List<AppointmentInterval> findActiveIntervalsByDentist(
      @Param("dentistId") Long dentistId,
      @Param("date") LocalDate date,
      @Param("excludedId") @Nullable Long excludedId);

  @Query(
      "SELECT new com.dh.dentalClinicMVC.entity.AppointmentInterval(a.time, a.durationMinutes) "
          + "FROM Appointment a "
          + "WHERE a.patient.id = :patientId AND a.date = :date "
          + "AND a.status <> com.dh.dentalClinicMVC.entity.AppointmentStatus.CANCELLED "
          + "AND (:excludedId IS NULL OR a.id <> :excludedId)")
  List<AppointmentInterval> findActiveIntervalsByPatient(
      @Param("patientId") Long patientId,
      @Param("date") LocalDate date,
      @Param("excludedId") @Nullable Long excludedId);

  @Query(
      "SELECT COUNT(a) > 0 FROM Appointment a "
          + "WHERE a.dentist.id = :dentistId "
          + "AND a.status = com.dh.dentalClinicMVC.entity.AppointmentStatus.IN_PROGRESS "
          + "AND (:excludedId IS NULL OR a.id <> :excludedId)")
  boolean existsInProgressByDentist(
      @Param("dentistId") Long dentistId, @Param("excludedId") @Nullable Long excludedId);

  List<Appointment> findByPatient_Id(Long patientId);

  // Everything that may block a start, in one query for the whole search.
  @Query(
      "SELECT new com.dh.dentalClinicMVC.entity.BusyInterval("
          + "a.dentist.id, a.patient.id, a.date, a.time, a.durationMinutes) "
          + "FROM Appointment a "
          + "WHERE a.date BETWEEN :from AND :to "
          + "AND a.status <> com.dh.dentalClinicMVC.entity.AppointmentStatus.CANCELLED "
          + "AND (a.dentist.id IN :dentistIds OR a.patient.id = :patientId)")
  List<BusyInterval> findBusyIntervals(
      @Param("dentistIds") List<Long> dentistIds,
      @Param("patientId") Long patientId,
      @Param("from") LocalDate from,
      @Param("to") LocalDate to);

  // Reception reads only these columns: the visit reason and contact data never leave the database.
  @Query(
      "SELECT new com.dh.dentalClinicMVC.dto.ReceptionAgendaDTO$Item("
          + "a.id, a.time, a.durationMinutes, a.treatmentName, a.status, "
          + "d.firstName, d.lastName, p.firstName, p.lastName) "
          + "FROM Appointment a JOIN a.dentist d LEFT JOIN a.patient p "
          + "WHERE a.date = :date "
          + "AND a.status <> com.dh.dentalClinicMVC.entity.AppointmentStatus.CANCELLED "
          + "ORDER BY a.time, d.lastName, d.firstName, a.id")
  List<ReceptionAgendaDTO.Item> findReceptionAgenda(@Param("date") LocalDate date);

  @Query(
      "SELECT new com.dh.dentalClinicMVC.dto.ReceptionPatientAppointmentsDTO$Item("
          + "a.id, a.date, a.time, a.durationMinutes, a.treatmentName, d.firstName, d.lastName) "
          + "FROM Appointment a JOIN a.dentist d "
          + "WHERE a.patient.id = :patientId "
          + "AND a.status = com.dh.dentalClinicMVC.entity.AppointmentStatus.SCHEDULED "
          + "AND (a.date > :today OR (a.date = :today AND a.time > :now)) "
          + "ORDER BY a.date, a.time, a.id")
  List<ReceptionPatientAppointmentsDTO.Item> findUpcomingForReception(
      @Param("patientId") Long patientId,
      @Param("today") LocalDate today,
      @Param("now") LocalTime now);

  // S3 (frontend-debt-and-cascade): guard for blocking patient deletion when appointments exist.
  boolean existsByPatientId(Long patientId);

  List<Appointment> findByDentist_Id(Long dentistId);

  // S2 (portfolio-polish): guard for blocking dentist deletion when appointments exist.
  boolean existsByDentistId(Long dentistId);

  long countByDateBetween(LocalDate startDate, LocalDate endDate);

  /** Obtiene las próximas citas con detalles de paciente y dentista */

  // Consulta para obtener las próximas citas con detalles de paciente y dentista
  @Query(
      "SELECT a.id, a.time, CONCAT(p.firstName, ' ', p.lastName) AS patientName, CONCAT(d.firstName, ' ', d.lastName) AS dentistName, a.date, a.status "
          + "FROM Appointment a "
          + "JOIN a.patient p "
          + "JOIN a.dentist d "
          + "WHERE a.date >= :fromDate "
          + "ORDER BY a.date ASC, a.time ASC")
  List<Object[]> findUpcomingAppointmentsWithDetails(@Param("fromDate") LocalDate fromDate);

  // Consulta para buscar citas con filtros
  @Query(
      "SELECT a FROM Appointment a "
          + "WHERE (:patient IS NULL OR LOWER(CONCAT(a.patient.firstName, ' ', a.patient.lastName)) LIKE LOWER(CONCAT('%', :patient, '%'))) "
          + "AND (:dentist IS NULL OR LOWER(CONCAT(a.dentist.firstName, ' ', a.dentist.lastName)) LIKE LOWER(CONCAT('%', :dentist, '%'))) "
          + "AND (:status IS NULL OR a.status = :status) "
          + "AND (:fromDate IS NULL OR a.date >= :fromDate) "
          + "AND (:toDate IS NULL OR a.date <= :toDate)")
  Page<Appointment> searchAppointments(
      @Param("patient") @Nullable String patient,
      @Param("dentist") @Nullable String dentist,
      @Param("status") @Nullable AppointmentStatus status,
      @Param("fromDate") @Nullable LocalDate fromDate,
      @Param("toDate") @Nullable LocalDate toDate,
      Pageable pageable);

  // Consulta para buscar citas por ID de paciente
  @Query(
      "SELECT a FROM Appointment a "
          + "WHERE (:patientId IS NULL OR a.patient.id = :patientId) "
          + "AND (:dentist IS NULL OR LOWER(CONCAT(a.dentist.firstName, ' ', a.dentist.lastName)) LIKE LOWER(CONCAT('%', :dentist, '%'))) "
          + "AND (:status IS NULL OR a.status = :status) "
          + "AND (:fromDate IS NULL OR a.date >= :fromDate) "
          + "AND (:toDate IS NULL OR a.date <= :toDate)")
  Page<Appointment> searchAppointmentsByPatientId(
      @Param("patientId") @Nullable Long patientId,
      @Param("dentist") @Nullable String dentist,
      @Param("status") @Nullable AppointmentStatus status,
      @Param("fromDate") @Nullable LocalDate fromDate,
      @Param("toDate") @Nullable LocalDate toDate,
      Pageable pageable);

  // Consulta para buscar citas por ID de dentista
  @Query(
      "SELECT a FROM Appointment a "
          + "WHERE (:dentistId IS NULL OR a.dentist.id = :dentistId) "
          + "AND (:patient IS NULL OR LOWER(CONCAT(a.patient.firstName, ' ', a.patient.lastName)) LIKE LOWER(CONCAT('%', :patient, '%'))) "
          + "AND (:status IS NULL OR a.status = :status) "
          + "AND (:fromDate IS NULL OR a.date >= :fromDate) "
          + "AND (:toDate IS NULL OR a.date <= :toDate)")
  Page<Appointment> searchAppointmentsByDentistId(
      @Param("dentistId") @Nullable Long dentistId,
      @Param("patient") @Nullable String patient,
      @Param("status") @Nullable AppointmentStatus status,
      @Param("fromDate") @Nullable LocalDate fromDate,
      @Param("toDate") @Nullable LocalDate toDate,
      Pageable pageable);

  // Consulta para buscar citas por ID de paciente y dentista
  @Query(
      "SELECT a FROM Appointment a "
          + "WHERE (:patientId IS NULL OR a.patient.id = :patientId) "
          + "AND (:dentistId IS NULL OR a.dentist.id = :dentistId) "
          + "AND (:status IS NULL OR a.status = :status) "
          + "AND (:fromDate IS NULL OR a.date >= :fromDate) "
          + "AND (:toDate IS NULL OR a.date <= :toDate)")
  Page<Appointment> searchAppointmentsByPatientIdAndDentistId(
      @Param("patientId") @Nullable Long patientId,
      @Param("dentistId") @Nullable Long dentistId,
      @Param("status") @Nullable AppointmentStatus status,
      @Param("fromDate") @Nullable LocalDate fromDate,
      @Param("toDate") @Nullable LocalDate toDate,
      Pageable pageable);

  // Consulta para buscar citas por ID de paciente y dentista
  @Query(
      "SELECT a FROM Appointment a "
          + "WHERE (:patient IS NULL OR LOWER(CONCAT(a.patient.firstName, ' ', a.patient.lastName)) LIKE LOWER(CONCAT('%', :patient, '%'))) "
          + "AND (:dentistId IS NULL OR a.dentist.id = :dentistId) "
          + "AND (:status IS NULL OR a.status = :status) "
          + "AND (:fromDate IS NULL OR a.date >= :fromDate) "
          + "AND (:toDate IS NULL OR a.date <= :toDate)")
  Page<Appointment> searchAppointmentsByPatientNameAndDentistId(
      @Param("patient") @Nullable String patient,
      @Param("dentistId") @Nullable Long dentistId,
      @Param("status") @Nullable AppointmentStatus status,
      @Param("fromDate") @Nullable LocalDate fromDate,
      @Param("toDate") @Nullable LocalDate toDate,
      Pageable pageable);

  // Consulta para buscar citas por ID de paciente y dentista
  @Query(
      "SELECT a FROM Appointment a "
          + "WHERE (:patientId IS NULL OR a.patient.id = :patientId) "
          + "AND (:dentist IS NULL OR LOWER(CONCAT(a.dentist.firstName, ' ', a.dentist.lastName)) LIKE LOWER(CONCAT('%', :dentist, '%'))) "
          + "AND (:status IS NULL OR a.status = :status) "
          + "AND (:fromDate IS NULL OR a.date >= :fromDate) "
          + "AND (:toDate IS NULL OR a.date <= :toDate)")
  Page<Appointment> searchAppointmentsByPatientIdAndDentistName(
      @Param("patientId") @Nullable Long patientId,
      @Param("dentist") @Nullable String dentist,
      @Param("status") @Nullable AppointmentStatus status,
      @Param("fromDate") @Nullable LocalDate fromDate,
      @Param("toDate") @Nullable LocalDate toDate,
      Pageable pageable);

  // Buscar por nombre de paciente Y nombre de odontólogo
  @Query(
      "SELECT a FROM Appointment a "
          + "WHERE (:patient IS NULL OR LOWER(CONCAT(a.patient.firstName, ' ', a.patient.lastName)) LIKE LOWER(CONCAT('%', :patient, '%'))) "
          + "AND (:dentist IS NULL OR LOWER(CONCAT(a.dentist.firstName, ' ', a.dentist.lastName)) LIKE LOWER(CONCAT('%', :dentist, '%'))) "
          + "AND (:status IS NULL OR a.status = :status) "
          + "AND (:fromDate IS NULL OR a.date >= :fromDate) "
          + "AND (:toDate IS NULL OR a.date <= :toDate)")
  Page<Appointment> searchAppointmentsByPatientNameAndDentistName(
      @Param("patient") @Nullable String patient,
      @Param("dentist") @Nullable String dentist,
      @Param("status") @Nullable AppointmentStatus status,
      @Param("fromDate") @Nullable LocalDate fromDate,
      @Param("toDate") @Nullable LocalDate toDate,
      Pageable pageable);

  // Buscar solo por nombre de paciente (y opcionalmente nombre de odontólogo)
  @Query(
      "SELECT a FROM Appointment a "
          + "WHERE (:patient IS NULL OR LOWER(CONCAT(a.patient.firstName, ' ', a.patient.lastName)) LIKE LOWER(CONCAT('%', :patient, '%'))) "
          + "AND (:dentist IS NULL OR LOWER(CONCAT(a.dentist.firstName, ' ', a.dentist.lastName)) LIKE LOWER(CONCAT('%', :dentist, '%'))) "
          + "AND (:status IS NULL OR a.status = :status) "
          + "AND (:fromDate IS NULL OR a.date >= :fromDate) "
          + "AND (:toDate IS NULL OR a.date <= :toDate)")
  Page<Appointment> searchAppointmentsByPatientName(
      @Param("patient") @Nullable String patient,
      @Param("dentist") @Nullable String dentist,
      @Param("status") @Nullable AppointmentStatus status,
      @Param("fromDate") @Nullable LocalDate fromDate,
      @Param("toDate") @Nullable LocalDate toDate,
      Pageable pageable);

  // Buscar solo por nombre de odontólogo (y opcionalmente nombre de paciente)
  @Query(
      "SELECT a FROM Appointment a "
          + "WHERE (:dentist IS NULL OR LOWER(CONCAT(a.dentist.firstName, ' ', a.dentist.lastName)) LIKE LOWER(CONCAT('%', :dentist, '%'))) "
          + "AND (:patient IS NULL OR LOWER(CONCAT(a.patient.firstName, ' ', a.patient.lastName)) LIKE LOWER(CONCAT('%', :patient, '%'))) "
          + "AND (:status IS NULL OR a.status = :status) "
          + "AND (:fromDate IS NULL OR a.date >= :fromDate) "
          + "AND (:toDate IS NULL OR a.date <= :toDate)")
  Page<Appointment> searchAppointmentsByDentistName(
      @Param("dentist") @Nullable String dentist,
      @Param("patient") @Nullable String patient,
      @Param("status") @Nullable AppointmentStatus status,
      @Param("fromDate") @Nullable LocalDate fromDate,
      @Param("toDate") @Nullable LocalDate toDate,
      Pageable pageable);

  // Conteo de citas agrupado por estado, respetando el mismo filtro opcional
  // fromDate/toDate/dentistId usado en las consultas de búsqueda de arriba.
  @Query(
      "SELECT a.status, COUNT(a) "
          + "FROM Appointment a "
          + "WHERE (:fromDate IS NULL OR a.date >= :fromDate) "
          + "AND (:toDate IS NULL OR a.date <= :toDate) "
          + "AND (:dentistId IS NULL OR a.dentist.id = :dentistId) "
          + "GROUP BY a.status")
  List<Object[]> countGroupedByStatus(
      @Param("fromDate") @Nullable LocalDate fromDate,
      @Param("toDate") @Nullable LocalDate toDate,
      @Param("dentistId") @Nullable Long dentistId);

  // Conteo de citas agrupado por dentista (id + nombre para mostrar), respetando
  // el mismo filtro opcional fromDate/toDate/dentistId.
  @Query(
      "SELECT a.dentist.id, CONCAT(d.firstName, ' ', d.lastName), COUNT(a) "
          + "FROM Appointment a "
          + "JOIN a.dentist d "
          + "WHERE (:fromDate IS NULL OR a.date >= :fromDate) "
          + "AND (:toDate IS NULL OR a.date <= :toDate) "
          + "AND (:dentistId IS NULL OR a.dentist.id = :dentistId) "
          + "GROUP BY a.dentist.id, d.firstName, d.lastName")
  List<Object[]> countGroupedByDentist(
      @Param("fromDate") @Nullable LocalDate fromDate,
      @Param("toDate") @Nullable LocalDate toDate,
      @Param("dentistId") @Nullable Long dentistId);

  // Conteo total de citas respetando el mismo filtro opcional fromDate/toDate/dentistId
  // usado en las demás consultas de dashboard.
  @Query(
      "SELECT COUNT(a) FROM Appointment a "
          + "WHERE (:fromDate IS NULL OR a.date >= :fromDate) "
          + "AND (:toDate IS NULL OR a.date <= :toDate) "
          + "AND (:dentistId IS NULL OR a.dentist.id = :dentistId)")
  long countFiltered(
      @Param("fromDate") @Nullable LocalDate fromDate,
      @Param("toDate") @Nullable LocalDate toDate,
      @Param("dentistId") @Nullable Long dentistId);

  @Query(
      "SELECT COUNT(a) FROM Appointment a "
          + "WHERE (:fromDate IS NULL OR a.date >= :fromDate) "
          + "AND (:toDate IS NULL OR a.date <= :toDate) "
          + "AND (:dentistId IS NULL OR a.dentist.id = :dentistId) "
          + "AND a.status <> com.dh.dentalClinicMVC.entity.AppointmentStatus.CANCELLED")
  long countActiveFiltered(
      @Param("fromDate") @Nullable LocalDate fromDate,
      @Param("toDate") @Nullable LocalDate toDate,
      @Param("dentistId") @Nullable Long dentistId);

  @Query(
      "SELECT COUNT(a) FROM Appointment a "
          + "WHERE (:fromDate IS NULL OR a.date >= :fromDate) "
          + "AND (:toDate IS NULL OR a.date <= :toDate) "
          + "AND (:dentistId IS NULL OR a.dentist.id = :dentistId) "
          + "AND a.status = :status")
  long countByStatusFiltered(
      @Param("fromDate") @Nullable LocalDate fromDate,
      @Param("toDate") @Nullable LocalDate toDate,
      @Param("dentistId") @Nullable Long dentistId,
      @Param("status") AppointmentStatus status);

  @Query(
      "SELECT a.date, COUNT(a) "
          + "FROM Appointment a "
          + "WHERE a.date >= :fromDate "
          + "AND a.date <= :toDate "
          + "AND a.status <> com.dh.dentalClinicMVC.entity.AppointmentStatus.CANCELLED "
          + "AND (:dentistId IS NULL OR a.dentist.id = :dentistId) "
          + "GROUP BY a.date")
  List<Object[]> countGroupedByDateActive(
      @Param("fromDate") LocalDate fromDate,
      @Param("toDate") LocalDate toDate,
      @Param("dentistId") @Nullable Long dentistId);

  // Próximas citas activas (SCHEDULED / IN_PROGRESS) con detalles e id de odontólogo, respetando
  // el mismo filtro opcional toDate/dentistId; fromDate siempre llega resuelto a max(hoy, from).
  @Query(
      "SELECT a.id, a.time, CONCAT(p.firstName, ' ', p.lastName) AS patientName, "
          + "CONCAT(d.firstName, ' ', d.lastName) AS dentistName, a.date, a.status, d.id, "
          + "a.durationMinutes, a.treatmentName "
          + "FROM Appointment a "
          + "JOIN a.patient p "
          + "JOIN a.dentist d "
          + "WHERE a.date >= :fromDate "
          + "AND (:toDate IS NULL OR a.date <= :toDate) "
          + "AND (:dentistId IS NULL OR a.dentist.id = :dentistId) "
          + "AND a.status IN (com.dh.dentalClinicMVC.entity.AppointmentStatus.SCHEDULED, "
          + "com.dh.dentalClinicMVC.entity.AppointmentStatus.IN_PROGRESS) "
          + "ORDER BY a.date ASC, a.time ASC")
  List<Object[]> findUpcomingAppointmentsFiltered(
      @Param("fromDate") LocalDate fromDate,
      @Param("toDate") @Nullable LocalDate toDate,
      @Param("dentistId") @Nullable Long dentistId);

  @Query(
      "SELECT a.id, d.id, CONCAT(p.firstName, ' ', p.lastName), a.date, a.time, "
          + "a.durationMinutes, a.treatmentName "
          + "FROM Appointment a "
          + "JOIN a.patient p "
          + "JOIN a.dentist d "
          + "WHERE a.status = com.dh.dentalClinicMVC.entity.AppointmentStatus.IN_PROGRESS "
          + "AND (:dentistId IS NULL OR d.id = :dentistId) "
          + "ORDER BY a.date ASC, a.time ASC")
  List<Object[]> findActiveInProgressDetails(@Param("dentistId") @Nullable Long dentistId);
}
