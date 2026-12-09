package com.dh.dentalClinicMVC.configuration;

import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Triggers the scheduled daily demo dataset reset without overlapping executions. */
@Component
@Profile("prod & !e2e")
@ConditionalOnProperty(
    name = {"app.demo.enabled", "app.demo.reset.enabled"},
    havingValue = "true")
public class DemoResetScheduler {

  private static final Logger log = LoggerFactory.getLogger(DemoResetScheduler.class);

  private final DemoResetService demoResetService;
  private final AtomicBoolean running = new AtomicBoolean(false);

  public DemoResetScheduler(DemoResetService demoResetService) {
    this.demoResetService = demoResetService;
  }

  @Scheduled(
      cron = "${app.demo.reset.cron:0 0 4 * * *}",
      zone = "${app.demo.reset.zone:America/Argentina/Buenos_Aires}")
  public void runScheduledReset() {
    if (!running.compareAndSet(false, true)) {
      log.warn("DemoResetScheduler: skipping tick because a previous demo reset is still running");
      return;
    }
    try {
      demoResetService.resetDemoData();
    } catch (RuntimeException ex) {
      log.error("DemoResetScheduler: scheduled demo reset failed", ex);
    } finally {
      running.set(false);
    }
  }
}
