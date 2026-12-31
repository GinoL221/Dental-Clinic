package com.dh.dentalClinicMVC.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

class FixedWindowLimiterTest {
  @Test
  void readsTimeInTheSameOrderAsUpdatesForOneKey() throws Exception {
    Clock clock = mock(Clock.class);
    CountDownLatch firstClock = new CountDownLatch(1);
    CountDownLatch releaseFirst = new CountDownLatch(1);
    AtomicInteger calls = new AtomicInteger();
    when(clock.millis())
        .thenAnswer(
            invocation -> {
              int call = calls.getAndIncrement();
              if (call == 1) {
                firstClock.countDown();
                if (!releaseFirst.await(10, TimeUnit.SECONDS)) {
                  throw new IllegalStateException("first clock call was not released");
                }
                return 1_000L;
              }
              return call == 0 ? 0L : 2_000L;
            });
    FixedWindowLimiter limiter = new FixedWindowLimiter(1, 1, clock);
    assertThat(limiter.tryAcquire("account").rejected()).isFalse();
    AtomicReference<Thread> secondThread = new AtomicReference<>();
    CountDownLatch secondStarted = new CountDownLatch(1);
    try (var executor = Executors.newFixedThreadPool(2)) {
      var first = executor.submit(() -> limiter.tryAcquire("account"));
      try {
        assertThat(firstClock.await(10, TimeUnit.SECONDS)).isTrue();
        var second =
            executor.submit(
                () -> {
                  secondThread.set(Thread.currentThread());
                  secondStarted.countDown();
                  return limiter.tryAcquire("account");
                });
        assertThat(secondStarted.await(10, TimeUnit.SECONDS)).isTrue();
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (!second.isDone()
            && secondThread.get().getState() != Thread.State.BLOCKED
            && System.nanoTime() < deadline) {
          Thread.onSpinWait();
        }
        assertThat(second.isDone() || secondThread.get().getState() == Thread.State.BLOCKED)
            .isTrue();
        releaseFirst.countDown();
        assertThat(first.get(10, TimeUnit.SECONDS).rejected()).isFalse();
        assertThat(second.get(10, TimeUnit.SECONDS).rejected()).isFalse();
      } finally {
        releaseFirst.countDown();
      }
    }
  }
}
