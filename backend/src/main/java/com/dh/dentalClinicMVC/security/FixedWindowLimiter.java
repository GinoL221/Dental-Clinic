package com.dh.dentalClinicMVC.security;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import java.time.Clock;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicLong;

/** In-memory fixed window of requests per key, backed by Caffeine. */
final class FixedWindowLimiter {

  private static final int MAX_TRACKED_KEYS = 10_000;

  private final int maxRequests;
  private final long windowMillis;
  private final Clock clock;
  private final Cache<String, WindowState> buckets;

  private record WindowState(long windowStartMillis, int count) {}

  /** A positive {@code retryAfterSeconds} means the request is over the limit. */
  record Attempt(long retryAfterSeconds, int count) {
    boolean rejected() {
      return retryAfterSeconds > 0L;
    }
  }

  FixedWindowLimiter(int maxRequests, long windowSeconds, Clock clock) {
    this.maxRequests = Math.max(1, maxRequests);
    long effectiveWindowSeconds = Math.max(1L, windowSeconds);
    this.windowMillis = effectiveWindowSeconds * 1000L;
    this.clock = clock;
    this.buckets =
        Caffeine.newBuilder()
            .maximumSize(MAX_TRACKED_KEYS)
            .expireAfterWrite(Duration.ofSeconds(effectiveWindowSeconds))
            .build();
  }

  Attempt tryAcquire(String key) {
    AtomicLong retryAfterSeconds = new AtomicLong(0L);

    WindowState updated =
        buckets
            .asMap()
            .compute(
                key,
                (ignored, current) -> {
                  // Read inside compute: updates for a key must see timestamps in order.
                  long now = clock.millis();
                  if (current == null || (now - current.windowStartMillis()) >= windowMillis) {
                    return new WindowState(now, 1);
                  }
                  if (current.count() >= maxRequests) {
                    long remainingMillis =
                        Math.max(1L, windowMillis - (now - current.windowStartMillis()));
                    retryAfterSeconds.set((remainingMillis + 999L) / 1000L);
                    return current;
                  }
                  return new WindowState(current.windowStartMillis(), current.count() + 1);
                });

    return new Attempt(retryAfterSeconds.get(), updated == null ? 0 : updated.count());
  }
}
