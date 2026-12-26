package com.dh.dentalClinicMVC.integration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.dto.AppointmentDTO;
import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.exception.DuplicateResourceException;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.service.IAppointmentService;
import java.time.LocalDate;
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
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Real competing transactions against disposable MySQL 8.4. Overlapping but non-identical starts
 * are not covered by the exact-slot unique key, so only application locking can reject them.
 */
class MySqlAppointmentConcurrencyTest extends AbstractMySqlIntegrationTest {

  private static final int ROUNDS = 10;

  @Autowired private IAppointmentService appointmentService;
  @Autowired private IDentistRepository dentistRepository;
  @Autowired private IPatientRepository patientRepository;
  @Autowired private PlatformTransactionManager transactionManager;

  private final String date = nextWeekday().toString();

  @Test
  void competingCreatesForOneDentistReserveOnlyOnce() throws Exception {
    long dentist = dentist(1);
    long first = patient(1);
    long second = patient(2);

    for (int round = 0; round < ROUNDS; round++) {
      assertOneWinner(() -> save(dentist, first, "10:00"), () -> save(dentist, second, "10:15"));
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
      assertOneWinner(() -> save(first, patient, "10:00"), () -> save(second, patient, "10:15"));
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
          () -> update(moving, dentist, first, "10:00"), () -> save(dentist, second, "10:15"));
      assertEquals(
          1,
          jdbcTemplate.queryForObject(
              "SELECT COUNT(*) FROM appointments WHERE time < '11:00:00'", Integer.class));
      jdbcTemplate.update("DELETE FROM appointments");
    }
  }

  @Test
  void editWaitingOnACancellationDoesNotOverwriteIt() throws Exception {
    long dentist = dentist(1);
    long patient = patient(1);
    long id = save(dentist, patient, "10:00").getId();

    whileCancelling(id, () -> update(id, dentist, patient, "11:00"));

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

  /** Runs the competitor while an independent transaction holds an uncommitted cancellation. */
  private void whileCancelling(long id, Callable<?> competitor) throws Exception {
    try (var executor = Executors.newSingleThreadExecutor()) {
      Future<?> pending =
          new TransactionTemplate(transactionManager)
              .execute(
                  tx -> {
                    jdbcTemplate.update(
                        "UPDATE appointments SET status = 'CANCELLED' WHERE id = ?", id);
                    Future<?> future = executor.submit(competitor);
                    assertThrows(TimeoutException.class, () -> future.get(2, TimeUnit.SECONDS));
                    return future;
                  });
      pending.get(30, TimeUnit.SECONDS);
    }
  }

  private void assertOneWinner(Callable<?> first, Callable<?> second) throws Exception {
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
    assertEquals(DuplicateResourceException.class, failures.getFirst().getClass());
  }

  private AppointmentDTO save(long dentist, long patient, String time) {
    return appointmentService.save(dto(null, dentist, patient, time));
  }

  private AppointmentDTO update(long id, long dentist, long patient, String time) throws Exception {
    return appointmentService.update(dto(id, dentist, patient, time));
  }

  private AppointmentDTO dto(Long id, long dentist, long patient, String time) {
    return AppointmentDTO.builder()
        .id(id)
        .dentistId(dentist)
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

  private long dentist(int number) {
    Dentist dentist = new Dentist();
    dentist.setFirstName("Dr");
    dentist.setLastName("Race");
    dentist.setEmail("dentist" + number + "@race.test");
    dentist.setRole(Role.DENTIST);
    dentist.setRegistrationNumber(number);
    return dentistRepository.save(dentist).getId();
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
