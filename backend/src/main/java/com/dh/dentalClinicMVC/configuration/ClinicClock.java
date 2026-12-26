package com.dh.dentalClinicMVC.configuration;

import java.time.Clock;
import java.time.LocalDateTime;
import java.time.ZoneId;
import org.springframework.stereotype.Component;

/**
 * Current civil time of the clinic, used by every scheduling rule whatever the JVM time zone is.
 * Stored appointment dates and times are already clinic civil values and are never converted.
 */
@Component
public class ClinicClock {

  public static final ZoneId ZONE = ZoneId.of("America/Argentina/Buenos_Aires");

  private final Clock clock;

  public ClinicClock() {
    this(Clock.systemUTC());
  }

  public ClinicClock(Clock clock) {
    this.clock = clock;
  }

  /** One snapshot: take both the date and the time of a decision from the same call. */
  public LocalDateTime now() {
    return LocalDateTime.ofInstant(clock.instant(), ZONE);
  }
}
