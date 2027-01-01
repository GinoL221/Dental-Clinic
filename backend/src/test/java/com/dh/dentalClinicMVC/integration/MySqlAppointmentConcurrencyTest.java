package com.dh.dentalClinicMVC.integration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.dto.AppointmentDTO;
import com.dh.dentalClinicMVC.dto.ReceptionBookingRequestDTO;
import com.dh.dentalClinicMVC.dto.ReceptionPatientIdentificationRequestDTO;
import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.exception.DuplicateResourceException;
import com.dh.dentalClinicMVC.exception.IdentificationRequiredException;
import com.dh.dentalClinicMVC.exception.InvalidStatusTransitionException;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.service.IAppointmentService;
import com.dh.dentalClinicMVC.service.IReceptionBookingService;
import com.dh.dentalClinicMVC.service.IReceptionPatientService;
import com.dh.dentalClinicMVC.support.AppUserAuthentication;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Real competing transactions against disposable MySQL 8.4. The exact-slot unique key does not
 * cover patients, and losing to it instead of to the application locks raises a different
 * exception.
 */
class MySqlAppointmentConcurrencyTest extends AbstractMySqlIntegrationTest {

  private static final int ROUNDS = 10;

  @Autowired private IAppointmentService appointmentService;
  @Autowired private IReceptionPatientService receptionPatientService;
  @Autowired private IReceptionBookingService receptionBookingService;
  @Autowired private IDentistRepository dentistRepository;
  @Autowired private IPatientRepository patientRepository;
  @Autowired private PlatformTransactionManager transactionManager;

  private final String date = nextClinicWeekday().toString();
  private long treatment;

  @BeforeEach
  void seedTreatment() {
    jdbcTemplate.update("INSERT INTO specialties (name) VALUES ('Race')");
    Long specialty = jdbcTemplate.queryForObject("SELECT MAX(id) FROM specialties", Long.class);
    jdbcTemplate.update(
        "INSERT INTO treatments (name, specialty_id, direct_booking, active) VALUES ('Control', ?, true, true)",
        specialty);
    treatment = jdbcTemplate.queryForObject("SELECT MAX(id) FROM treatments", Long.class);
    jdbcTemplate.update(
        "INSERT INTO treatment_durations (treatment_id, minutes) VALUES (?, 30)", treatment);
  }

  @Test
  void failedEventInsertRollsBackBooking() throws Exception {
    long dentist = dentist(1);
    long patient = patient(1);
    // Force a real SQL error on the event insert after the appointment ID was allocated.
    String oversizedActor = "a".repeat(256) + "@race.test";
    assertThrows(
        org.springframework.dao.DataIntegrityViolationException.class,
        () ->
            as(
                oversizedActor,
                Role.ADMIN,
                () -> appointmentService.save(dto(null, dentist, patient, "10:00"))));
    assertEquals(
        0, jdbcTemplate.queryForObject("SELECT COUNT(*) FROM appointments", Integer.class));
    assertEquals(
        0, jdbcTemplate.queryForObject("SELECT COUNT(*) FROM appointment_events", Integer.class));
  }

  @Test
  void aDoubleIdentificationNeverFails() throws Exception {
    long patient = patient(1);
    var request =
        new ReceptionPatientIdentificationRequestDTO("Patient", "Race", 1, "patient1@race.test");
    for (int round = 0; round < ROUNDS; round++) {
      // Both requests also delete this expired row.
      jdbcTemplate.update("DELETE FROM reception_identifications");
      jdbcTemplate.update(
          "INSERT INTO reception_identifications (account_id, patient_id, expires_at)"
              + " VALUES (20, ?, '2020-01-01')",
          patient);
      CyclicBarrier barrier = new CyclicBarrier(2);
      Callable<Object> identify =
          () -> {
            barrier.await(10, TimeUnit.SECONDS);
            return receptionPatientService.identify(request, 20L);
          };
      try (var executor = Executors.newFixedThreadPool(2)) {
        for (Future<Object> future :
            List.of(executor.submit(identify), executor.submit(identify))) {
          future.get(30, TimeUnit.SECONDS);
        }
      }
      assertEquals(
          2,
          jdbcTemplate.queryForObject(
              "SELECT COUNT(*) FROM reception_identifications"
                  + " WHERE account_id = 20 AND expires_at > '2020-01-01'",
              Integer.class));
    }
  }

  @Test
  void identificationMustStillBeLiveWhenTheParticipantLockIsReleased() throws Exception {
    long dentist = dentist(1);
    long patient = patient(1);
    receptionPatientService.identify(
        new ReceptionPatientIdentificationRequestDTO("Patient", "Race", 1, "patient1@race.test"),
        20L);
    var request =
        new ReceptionBookingRequestDTO(
            treatment,
            dentist,
            LocalDate.parse(date),
            LocalTime.of(10, 0),
            ReceptionBookingRequestDTO.DeskChannel.PHONE,
            null);

    whileHoldingLock(
        () -> {
          jdbcTemplate.queryForObject(
              "SELECT id FROM users WHERE id = ? FOR UPDATE", Long.class, patient);
          // The competing booking sees the old expiry until this transaction commits.
          assertEquals(
              1,
              jdbcTemplate.update(
                  "UPDATE reception_identifications SET expires_at = '2020-01-01' WHERE account_id = 20 AND patient_id = ?",
                  patient));
        },
        () ->
            assertThrows(
                IdentificationRequiredException.class,
                () ->
                    as(
                        "desk@race.test",
                        Role.RECEPTIONIST,
                        () -> receptionBookingService.book(20L, patient, request))));
    assertEquals(0, activeAppointments());
    assertEquals(
        0, jdbcTemplate.queryForObject("SELECT COUNT(*) FROM appointment_events", Integer.class));
  }

  @Test
  void receptionAndAnotherBookingCompeteForOneTimeAndOnlyOneWins() throws Exception {
    long dentist = dentist(1);
    long identified = patient(1);
    long other = patient(2);
    var identity =
        new ReceptionPatientIdentificationRequestDTO("Patient", "Race", 1, "patient1@race.test");
    receptionPatientService.identify(identity, 20L);
    var request =
        new ReceptionBookingRequestDTO(
            treatment,
            dentist,
            LocalDate.parse(date),
            LocalTime.of(10, 0),
            ReceptionBookingRequestDTO.DeskChannel.PHONE,
            null);
    for (int round = 0; round < ROUNDS; round++) {
      assertOneWinner(
          () ->
              as(
                  "desk@race.test",
                  Role.RECEPTIONIST,
                  () -> receptionBookingService.book(20L, identified, request)),
          () -> save(dentist, other, "10:00"));
      assertEquals(1, activeAppointments());
      assertEquals(
          1, jdbcTemplate.queryForObject("SELECT COUNT(*) FROM appointment_events", Integer.class));
      jdbcTemplate.update("DELETE FROM appointments");
      jdbcTemplate.update("DELETE FROM appointment_events");
    }
  }

  @Test
  void anEmptyReasonOverAMissingOneChangesNothing() throws Exception {
    long dentist = dentist(1);
    long patient = patient(1);
    AppointmentDTO booking = dto(null, dentist, patient, "10:00");
    booking.setDescription(null);
    long id = as("admin@race.test", Role.ADMIN, () -> appointmentService.save(booking)).getId();
    AppointmentDTO edit = dto(id, dentist, patient, "10:00");
    edit.setDescription("");
    as("admin@race.test", Role.ADMIN, () -> appointmentService.update(edit));
    assertNull(
        jdbcTemplate.queryForObject(
            "SELECT description FROM appointments WHERE id = ?", String.class, id));
    assertEquals(
        1, jdbcTemplate.queryForObject("SELECT COUNT(*) FROM appointment_events", Integer.class));
  }

  @Test
  void historySurvivesDeletionAndSkipsUnchangedEdits() throws Exception {
    long dentist = dentist(1);
    long patient = patient(1);
    long id = save(dentist, patient, "10:00").getId();
    update(id, dentist, patient, "10:00");
    update(id, dentist, patient, "11:00");
    AppointmentDTO edit = dto(id, dentist, patient, "11:00");
    edit.setDescription("private reason");
    as("admin@race.test", Role.ADMIN, () -> appointmentService.update(edit));
    as(
        "admin@race.test",
        Role.ADMIN,
        () -> appointmentService.updateStatus(id, AppointmentStatus.IN_PROGRESS));
    as("admin@race.test", Role.ADMIN, () -> appointmentService.delete(id));
    assertEquals(
        0,
        jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM appointments WHERE id = ?", Integer.class, id));
    var events =
        jdbcTemplate.queryForList(
            "SELECT * FROM appointment_events WHERE appointment_id = ? ORDER BY id", id);
    assertEquals(
        List.of("CREATED", "UPDATED", "UPDATED", "STATUS_CHANGED", "DELETED"),
        events.stream().map(e -> e.get("action")).toList());
    var created = events.getFirst();
    assertEquals("admin@race.test", created.get("actor_email"));
    assertEquals("ADMIN", created.get("actor_role"));
    assertNull(created.get("requested_by"));
    assertNull(created.get("channel"));
    assertNotNull(created.get("occurred_at"));
    assertNull(created.get("old_status"));
    assertEquals("SCHEDULED", created.get("new_status"));
    assertEquals(dentist, created.get("new_dentist_id"));
    assertEquals(patient, created.get("new_patient_id"));
    assertEquals(date, created.get("new_date").toString());
    assertEquals(treatment, created.get("new_treatment_id"));
    assertEquals("Control", created.get("new_treatment_name"));
    assertEquals(30, created.get("new_duration_minutes"));
    assertEquals("10:00:00", events.get(1).get("old_time").toString());
    assertEquals("11:00:00", events.get(1).get("new_time").toString());
    assertEquals(true, events.get(2).get("reason_changed"));
    assertFalse(events.toString().contains("private reason"));
    assertEquals("IN_PROGRESS", events.getLast().get("old_status"));
    assertNull(events.getLast().get("new_status"));
  }

  @Test
  void competingCreatesForOneDentistReserveOnlyOnce() throws Exception {
    long dentist = dentist(1);
    long first = patient(1);
    long second = patient(2);

    for (int round = 0; round < ROUNDS; round++) {
      assertOneWinner(() -> save(dentist, first, "10:00"), () -> save(dentist, second, "10:00"));
      assertEquals(1, activeAppointments());
      jdbcTemplate.update("DELETE FROM appointments");
    }
  }

  @Test
  void competingCreatesForOnePatientReserveOnlyOnce() throws Exception {
    long first = dentist(1);
    long second = dentist(2);
    long patient = patient(1);

    for (int round = 0; round < ROUNDS; round++) {
      assertOneWinner(() -> save(first, patient, "10:00"), () -> save(second, patient, "10:00"));
      assertEquals(1, activeAppointments());
      jdbcTemplate.update("DELETE FROM appointments");
    }
  }

  @Test
  void competingCreateAndEditReserveOnlyOnce() throws Exception {
    long dentist = dentist(1);
    long first = patient(1);
    long second = patient(2);

    for (int round = 0; round < ROUNDS; round++) {
      long moving = save(dentist, first, "15:00").getId();
      assertOneWinner(
          () -> update(moving, dentist, first, "10:00"), () -> save(dentist, second, "10:00"));
      assertEquals(
          1,
          jdbcTemplate.queryForObject(
              "SELECT COUNT(*) FROM appointments WHERE time < '11:00:00'", Integer.class));
      jdbcTemplate.update("DELETE FROM appointments");
    }
  }

  @Test
  void competingMovesOfLongAppointmentsWithDifferentStartsReserveOnlyOnce() throws Exception {
    long dentist = dentist(1);
    long first = patient(1);
    long second = patient(2);

    for (int round = 0; round < ROUNDS; round++) {
      // Different starts, so the unique slot key cannot decide: only the stored durations collide.
      long early = save(dentist, first, "08:00").getId();
      long late = save(dentist, second, "14:00").getId();
      jdbcTemplate.update("UPDATE appointments SET duration_minutes = 90");

      assertOneWinner(
          () -> update(early, dentist, first, "10:00"),
          () -> update(late, dentist, second, "11:00"));

      assertEquals(
          1,
          jdbcTemplate.queryForObject(
              "SELECT COUNT(*) FROM appointments WHERE time IN ('10:00:00', '11:00:00')",
              Integer.class));
      jdbcTemplate.update("DELETE FROM appointments");
    }
  }

  @Test
  void editWaitingOnACancellationDoesNotOverwriteIt() throws Exception {
    long dentist = dentist(1);
    long patient = patient(1);
    long id = save(dentist, patient, "10:00").getId();

    whileCancelling(
        id,
        () ->
            assertThrows(
                InvalidStatusTransitionException.class,
                () -> update(id, dentist, patient, "11:00")));

    assertEquals("CANCELLED", statusOf(id));
  }

  @Test
  void dentistStatusChangeWaitingOnACancellationCannotReviveIt() throws Exception {
    long dentist = dentist(1);
    long id = save(dentist, patient(1), "10:00").getId();
    jdbcTemplate.update("UPDATE users SET must_change_password = false WHERE id = ?", dentist);
    String auth = "Bearer " + jwtService.generateToken(userRepository.findById(dentist).get());

    whileCancelling(
        id,
        () ->
            mockMvc
                .perform(
                    patch("/appointments/{id}/status", id)
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("status", "IN_PROGRESS"))))
                .andExpect(status().isConflict()));

    assertEquals("CANCELLED", statusOf(id));
  }

  @Test
  void patientCancelWaitingOnReassignmentIsForbiddenAndDoesNotCancel() throws Exception {
    long dentist = dentist(1);
    long patient1 = patient(1);
    long patient2 = patient(2);
    long id = save(dentist, patient1, "10:00").getId();
    jdbcTemplate.update("UPDATE users SET must_change_password = false WHERE id = ?", patient1);
    String auth = "Bearer " + jwtService.generateToken(userRepository.findById(patient1).get());

    whileHoldingLock(
        () ->
            jdbcTemplate.update(
                "UPDATE appointments SET patient_id = ? WHERE id = ?", patient2, id),
        () ->
            mockMvc
                .perform(patch("/appointments/{id}/cancel", id).header("Authorization", auth))
                .andExpect(status().isForbidden()));

    assertEquals("SCHEDULED", statusOf(id));
    assertEquals(patient2, patientIdOf(id));
  }

  @Test
  void patientCancelWaitingOnInProgressTransitionConflictsAndDoesNotCancel() throws Exception {
    long dentist = dentist(1);
    long patient1 = patient(1);
    long id = save(dentist, patient1, "10:00").getId();
    jdbcTemplate.update("UPDATE users SET must_change_password = false WHERE id = ?", patient1);
    String auth = "Bearer " + jwtService.generateToken(userRepository.findById(patient1).get());

    whileHoldingLock(
        () ->
            jdbcTemplate.update("UPDATE appointments SET status = 'IN_PROGRESS' WHERE id = ?", id),
        () ->
            mockMvc
                .perform(patch("/appointments/{id}/cancel", id).header("Authorization", auth))
                .andExpect(status().isConflict()));

    assertEquals("IN_PROGRESS", statusOf(id));
  }

  @Test
  void competingPatientCancelsSucceedOnlyOnce() throws Exception {
    long dentist = dentist(1);
    long patient1 = patient(1);
    String patientEmail = "patient1@race.test";

    for (int round = 0; round < ROUNDS; round++) {
      long id = save(dentist, patient1, "10:00").getId();
      assertOneLoser(
          InvalidStatusTransitionException.class,
          () ->
              as(patientEmail, Role.PATIENT, () -> appointmentService.cancelOwn(patientEmail, id)),
          () ->
              as(patientEmail, Role.PATIENT, () -> appointmentService.cancelOwn(patientEmail, id)));
      assertEquals("CANCELLED", statusOf(id));
      assertEquals(
          List.of("CREATED", "CANCELLED"),
          jdbcTemplate.queryForList(
              "SELECT action FROM appointment_events WHERE appointment_id = ? ORDER BY id",
              String.class,
              id));
      jdbcTemplate.update("DELETE FROM appointments");
    }
  }

  @Test
  void competingInProgressTransitionsForOneDentistSucceedOnlyOnce() throws Exception {
    long dentist = dentist(1);
    long firstPatient = patient(1);
    long secondPatient = patient(2);

    for (int round = 0; round < ROUNDS; round++) {
      long first = save(dentist, firstPatient, "10:00").getId();
      long second = save(dentist, secondPatient, "11:00").getId();
      assertOneLoser(
          InvalidStatusTransitionException.class,
          () ->
              as(
                  "admin@race.test",
                  Role.ADMIN,
                  () -> appointmentService.updateStatus(first, AppointmentStatus.IN_PROGRESS)),
          () ->
              as(
                  "admin@race.test",
                  Role.ADMIN,
                  () -> appointmentService.updateStatus(second, AppointmentStatus.IN_PROGRESS)));
      assertEquals(
          1,
          jdbcTemplate.queryForObject(
              "SELECT COUNT(*) FROM appointments WHERE status = 'IN_PROGRESS'", Integer.class));
      jdbcTemplate.update("DELETE FROM appointments");
    }
  }

  /** Runs the competitor while an independent transaction holds an uncommitted cancellation. */
  private void whileCancelling(long id, Callable<?> competitor) throws Exception {
    whileHoldingLock(
        () -> jdbcTemplate.update("UPDATE appointments SET status = 'CANCELLED' WHERE id = ?", id),
        competitor);
  }

  private void whileHoldingLock(Runnable uncommittedUpdate, Callable<?> competitor)
      throws Exception {
    try (var executor = Executors.newSingleThreadExecutor()) {
      Future<?> pending =
          new TransactionTemplate(transactionManager)
              .execute(
                  tx -> {
                    uncommittedUpdate.run();
                    Future<?> future = executor.submit(competitor);
                    assertThrows(TimeoutException.class, () -> future.get(2, TimeUnit.SECONDS));
                    return future;
                  });
      pending.get(30, TimeUnit.SECONDS);
    }
  }

  private void assertOneWinner(Callable<?> first, Callable<?> second) throws Exception {
    assertOneLoser(DuplicateResourceException.class, first, second);
  }

  private void assertOneLoser(
      Class<? extends Throwable> expectedFailure, Callable<?> first, Callable<?> second)
      throws Exception {
    CyclicBarrier barrier = new CyclicBarrier(2);
    List<Throwable> failures = new ArrayList<>();
    try (var executor = Executors.newFixedThreadPool(2)) {
      List<Future<Object>> futures = new ArrayList<>();
      for (Callable<?> task : List.of(first, second)) {
        futures.add(
            executor.submit(
                () -> {
                  barrier.await(10, TimeUnit.SECONDS);
                  return task.call();
                }));
      }
      for (Future<Object> future : futures) {
        try {
          future.get(30, TimeUnit.SECONDS);
        } catch (ExecutionException e) {
          failures.add(e.getCause());
        }
      }
    }
    assertEquals(1, failures.size(), "exactly one competitor must lose: " + failures);
    assertEquals(expectedFailure, failures.getFirst().getClass());
  }

  private static <T> T as(String email, Role role, Callable<T> operation) throws Exception {
    SecurityContextHolder.getContext().setAuthentication(AppUserAuthentication.of(email, role));
    try {
      return operation.call();
    } finally {
      SecurityContextHolder.clearContext();
    }
  }

  private AppointmentDTO save(long dentist, long patient, String time) throws Exception {
    return as(
        "admin@race.test",
        Role.ADMIN,
        () -> appointmentService.save(dto(null, dentist, patient, time)));
  }

  private AppointmentDTO update(long id, long dentist, long patient, String time) throws Exception {
    return as(
        "admin@race.test",
        Role.ADMIN,
        () -> appointmentService.update(dto(id, dentist, patient, time)));
  }

  private AppointmentDTO dto(Long id, long dentist, long patient, String time) {
    return AppointmentDTO.builder()
        .id(id)
        .dentistId(dentist)
        .treatmentId(id == null ? treatment : null)
        .patientId(patient)
        .date(date)
        .time(time)
        .description("race")
        .build();
  }

  private int activeAppointments() {
    return jdbcTemplate.queryForObject(
        "SELECT COUNT(*) FROM appointments WHERE status <> 'CANCELLED'", Integer.class);
  }

  private String statusOf(long id) {
    return jdbcTemplate.queryForObject(
        "SELECT status FROM appointments WHERE id = ?", String.class, id);
  }

  private long patientIdOf(long id) {
    return jdbcTemplate.queryForObject(
        "SELECT patient_id FROM appointments WHERE id = ?", Long.class, id);
  }

  private static LocalDate nextClinicWeekday() {
    LocalDate candidate = LocalDate.now(ClinicClock.ZONE).plusDays(1);
    while (candidate.getDayOfWeek() == DayOfWeek.SATURDAY
        || candidate.getDayOfWeek() == DayOfWeek.SUNDAY) {
      candidate = candidate.plusDays(1);
    }
    return candidate;
  }

  private long dentist(int number) {
    Dentist dentist = new Dentist();
    dentist.setFirstName("Dr");
    dentist.setLastName("Race");
    dentist.setEmail("dentist" + number + "@race.test");
    dentist.setRole(Role.DENTIST);
    dentist.setRegistrationNumber(number);
    Long id = dentistRepository.save(dentist).getId();
    jdbcTemplate.update(
        "INSERT INTO dentist_specialty (dentist_id, specialty_id) "
            + "SELECT ?, specialty_id FROM treatments WHERE id = ?",
        id,
        treatment);
    jdbcTemplate.update(
        "INSERT INTO dentist_treatment (dentist_id, treatment_id) VALUES (?, ?)", id, treatment);
    return id;
  }

  private long patient(int number) {
    Patient patient = new Patient();
    patient.setFirstName("Patient");
    patient.setLastName("Race");
    patient.setEmail("patient" + number + "@race.test");
    patient.setRole(Role.PATIENT);
    patient.setCardIdentity(number);
    patient.setAdmissionDate(LocalDate.now());
    return patientRepository.save(patient).getId();
  }
}
