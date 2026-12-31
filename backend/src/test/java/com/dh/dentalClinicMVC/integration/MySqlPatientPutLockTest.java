package com.dh.dentalClinicMVC.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import java.time.LocalDate;
import java.util.Properties;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.aopalliance.intercept.MethodInterceptor;
import org.junit.jupiter.api.Test;
import org.springframework.aop.framework.Advised;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.testcontainers.mysql.MySQLContainer;

class MySqlPatientPutLockTest extends AbstractMySqlIntegrationTest {
  @Autowired private IPatientRepository patients;
  @Autowired private MySQLContainer container;

  @Test
  void profileLockBlocksResetUntilProfileCommit() throws Exception {
    String oldPassword = "Original123!";
    String admin = seedAdminAndGetBearerToken("admin.lock@mysql.test");
    Patient patient = new Patient();
    patient.setFirstName("Before");
    patient.setLastName("Patient");
    patient.setEmail("patient.lock@mysql.test");
    patient.setPassword(passwordEncoder.encode(oldPassword));
    patient.setRole(Role.PATIENT);
    patient.setCardIdentity(33111222);
    patient.setAdmissionDate(LocalDate.of(2025, 1, 1));
    patient = patients.saveAndFlush(patient);
    Long id = patient.getId();
    String email = patient.getEmail();
    CountDownLatch locked = new CountDownLatch(1);
    CountDownLatch continuePut = new CountDownLatch(1);
    CountDownLatch beforeCommit = new CountDownLatch(1);
    CountDownLatch commit = new CountDownLatch(1);
    AtomicReference<Thread> putThread = new AtomicReference<>();
    AtomicReference<Thread> resetThread = new AtomicReference<>();
    AtomicReference<Long> putConnection = new AtomicReference<>();
    AtomicReference<Long> resetConnection = new AtomicReference<>();
    CountDownLatch resetAtLock = new CountDownLatch(1);
    MethodInterceptor advice =
        invocation -> {
          if (!invocation.getMethod().getName().equals("lockTokenVersion")) {
            return invocation.proceed();
          }
          if (Thread.currentThread() == resetThread.get()) {
            resetConnection.set(jdbcTemplate.queryForObject("SELECT CONNECTION_ID()", Long.class));
            resetAtLock.countDown();
            return invocation.proceed();
          }
          Object result = invocation.proceed();
          if (Thread.currentThread() == putThread.get()) {
            putConnection.set(jdbcTemplate.queryForObject("SELECT CONNECTION_ID()", Long.class));
            TransactionSynchronizationManager.registerSynchronization(
                new TransactionSynchronization() {
                  @Override
                  public void beforeCommit(boolean readOnly) {
                    beforeCommit.countDown();
                    await(commit);
                  }
                });
            locked.countDown();
            await(continuePut);
          }
          return result;
        };
    Advised proxy = (Advised) patients;
    proxy.addAdvice(0, advice);
    try (var executor = Executors.newFixedThreadPool(2)) {
      try {
        var putResult =
            executor.submit(
                () -> {
                  putThread.set(Thread.currentThread());
                  String body =
                      "{\"firstName\":\"After\",\"lastName\":\"Patient\",\"email\":\"%s\","
                          + "\"cardIdentity\":33111222,\"admissionDate\":\"2025-01-01\"}";
                  return mockMvc
                      .perform(
                          put("/patients/{id}", id)
                              .header("Authorization", admin)
                              .contentType(MediaType.APPLICATION_JSON)
                              .content(body.formatted(email)))
                      .andReturn()
                      .getResponse();
                });
        assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();
        var resetResult =
            executor.submit(
                () -> {
                  resetThread.set(Thread.currentThread());
                  return mockMvc
                      .perform(
                          post("/patients/{id}/temporary-password", id)
                              .header("Authorization", admin))
                      .andReturn()
                      .getResponse();
                });
        assertThat(resetAtLock.await(10, TimeUnit.SECONDS)).isTrue();
        assertWaiting(putConnection.get(), resetConnection.get());
        continuePut.countDown();
        assertThat(beforeCommit.await(10, TimeUnit.SECONDS)).isTrue();
        assertWaiting(putConnection.get(), resetConnection.get());
        assertThat(resetResult.isDone()).isFalse();
        commit.countDown();
        assertThat(putResult.get(10, TimeUnit.SECONDS).getStatus()).isEqualTo(200);
        MockHttpServletResponse reset = resetResult.get(10, TimeUnit.SECONDS);
        assertThat(reset.getStatus()).isEqualTo(200);
        String temporary =
            objectMapper.readTree(reset.getContentAsString()).get("temporaryPassword").asString();
        Patient stored = patients.findById(id).orElseThrow();
        assertThat(stored.getFirstName()).isEqualTo("After");
        assertThat(stored.isMustChangePassword()).isTrue();
        assertThat(stored.getTokenVersion()).isEqualTo(1);
        assertThat(passwordEncoder.matches(oldPassword, stored.getPassword())).isFalse();
        assertThat(passwordEncoder.matches(temporary, stored.getPassword())).isTrue();
        assertThat(login(email, oldPassword)).isEqualTo(401);
        assertThat(login(email, temporary)).isEqualTo(200);
      } finally {
        continuePut.countDown();
        commit.countDown();
      }
    } finally {
      proxy.removeAdvice(advice);
    }
  }

  private void assertWaiting(Long blocker, Long waiter) {
    String sql =
        "SELECT COUNT(*) FROM performance_schema.data_lock_waits w "
            + "JOIN performance_schema.data_locks l ON l.ENGINE_LOCK_ID = w.BLOCKING_ENGINE_LOCK_ID "
            + "JOIN performance_schema.threads b ON b.THREAD_ID = w.BLOCKING_THREAD_ID "
            + "JOIN performance_schema.threads r ON r.THREAD_ID = w.REQUESTING_THREAD_ID "
            + "WHERE l.OBJECT_SCHEMA = DATABASE() AND l.OBJECT_NAME = 'users' "
            + "AND b.PROCESSLIST_ID = ? AND r.PROCESSLIST_ID = ?";
    // The polling deadline is only checked between calls, so each call is bounded as well.
    Properties limits = new Properties();
    limits.setProperty("connectTimeout", "5000");
    limits.setProperty("socketTimeout", "5000");
    DriverManagerDataSource source =
        new DriverManagerDataSource(container.getJdbcUrl(), "root", container.getPassword());
    source.setConnectionProperties(limits);
    JdbcTemplate observer = new JdbcTemplate(source);
    observer.setQueryTimeout(3);
    long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
    int count;
    do {
      count = observer.queryForObject(sql, Integer.class, blocker, waiter);
      if (count > 0) {
        return;
      }
      Thread.onSpinWait();
    } while (System.nanoTime() < deadline);
    assertThat(count).as("reset waits for the PUT users row lock").isPositive();
  }

  private int login(String email, String password) throws Exception {
    return mockMvc
        .perform(
            post("/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        java.util.Map.of("email", email, "password", password))))
        .andReturn()
        .getResponse()
        .getStatus();
  }

  private static void await(CountDownLatch latch) {
    try {
      if (!latch.await(10, TimeUnit.SECONDS)) {
        throw new IllegalStateException("test synchronization timed out");
      }
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException(e);
    }
  }
}
