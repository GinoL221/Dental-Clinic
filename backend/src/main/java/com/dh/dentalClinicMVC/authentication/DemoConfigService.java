package com.dh.dentalClinicMVC.authentication;

import com.dh.dentalClinicMVC.configuration.DemoModePolicy;
import com.dh.dentalClinicMVC.configuration.DemoResetScheduler;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/** Reports the demo configuration from the live beans, without touching the database. */
@Service
public class DemoConfigService {

  private final DemoModePolicy demoModePolicy;
  private final ObjectProvider<DemoResetScheduler> resetScheduler;
  private final String resetCron;

  public DemoConfigService(
      DemoModePolicy demoModePolicy,
      ObjectProvider<DemoResetScheduler> resetScheduler,
      @Value("${app.demo.reset.cron:0 0 4 * * *}") String resetCron) {
    this.demoModePolicy = demoModePolicy;
    this.resetScheduler = resetScheduler;
    this.resetCron = resetCron;
  }

  public DemoConfigResponse current() {
    // The scheduler bean only exists when its profile and property conditions hold.
    boolean resetScheduled =
        demoModePolicy.isEnabled()
            && resetScheduler.getIfAvailable() != null
            && !Scheduled.CRON_DISABLED.equals(resetCron);
    return new DemoConfigResponse(
        demoModePolicy.isEnabled(), resetScheduled, demoModePolicy.appointmentReasons());
  }
}
