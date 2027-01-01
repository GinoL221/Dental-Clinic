package com.dh.dentalClinicMVC.configuration;

import jakarta.persistence.EntityManager;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Atomically resets domain tables and re-seeds the portfolio demo dataset when opt-in demo mode and
 * scheduled reset are both enabled. Never touches {@code flyway_schema_history}.
 */
@Service
@Profile("prod & !e2e")
@ConditionalOnProperty(
    name = {"app.demo.enabled", "app.demo.reset.enabled"},
    havingValue = "true")
public class DemoResetService {

  private static final Logger log = LoggerFactory.getLogger(DemoResetService.class);

  // Ordered child-to-parent per the foreign keys of V1 and V9.
  // Uses DELETE FROM (never TRUNCATE) so MySQL preserves transactional rollback.
  private static final List<String> TABLES_IN_DELETE_ORDER =
      List.of(
          "appointments",
          // Writers lock appointments before inserting events; preserve that order.
          "appointment_events",
          "reception_identifications",
          "dentist_treatment",
          "treatment_durations",
          "treatments",
          "dentist_specialty",
          "patients",
          "dentists",
          "users",
          "addresses",
          "specialties");

  // Full sweeps protect parent inserts; appointments are locked by existing primary key only.
  private static final List<String> TABLES_IN_LOCK_ORDER = List.of("users", "specialties");

  private final EntityManager entityManager;
  private final DemoSeedService demoSeedService;
  private final DemoModePolicy demoModePolicy;
  private final DemoResetProperties demoResetProperties;
  private final TransactionTemplate separateRead;

  public DemoResetService(
      EntityManager entityManager,
      DemoSeedService demoSeedService,
      DemoModePolicy demoModePolicy,
      DemoResetProperties demoResetProperties,
      PlatformTransactionManager transactionManager) {
    this.entityManager = entityManager;
    this.demoSeedService = demoSeedService;
    this.demoModePolicy = demoModePolicy;
    this.demoResetProperties = demoResetProperties;
    this.separateRead = new TransactionTemplate(transactionManager);
    this.separateRead.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.separateRead.setReadOnly(true);
  }

  @Transactional(isolation = Isolation.REPEATABLE_READ)
  @CacheEvict(cacheNames = "dashboardSnapshot", allEntries = true)
  public void resetDemoData() {
    if (!demoModePolicy.isEnabled() || !demoResetProperties.enabled()) {
      throw new IllegalStateException(
          "Demo reset requires both app.demo.enabled=true and app.demo.reset.enabled=true");
    }

    log.info("DemoResetService: starting scheduled demo dataset reset");
    // Listed in its own transaction: a plain read here would fix the REPEATABLE_READ snapshot
    // before
    // the locks are held, and the seed would still see rows that others deleted meanwhile.
    List<?> appointmentIds =
        separateRead.execute(
            status ->
                entityManager
                    .createNativeQuery("SELECT id FROM appointments ORDER BY id")
                    .getResultList());
    for (Object id : appointmentIds) {
      entityManager
          .createNativeQuery("SELECT id FROM appointments WHERE id = ? FOR UPDATE")
          .setParameter(1, id)
          .getResultList();
    }
    for (String table : TABLES_IN_LOCK_ORDER) {
      entityManager
          .createNativeQuery("SELECT id FROM " + table + " ORDER BY id FOR UPDATE")
          .getResultList();
    }
    for (String table : TABLES_IN_DELETE_ORDER) {
      entityManager.createNativeQuery("DELETE FROM " + table).executeUpdate();
    }
    entityManager.flush();
    entityManager.clear();

    demoSeedService.seedIfEmpty();
    log.info("DemoResetService: scheduled demo dataset reset completed");
  }
}
