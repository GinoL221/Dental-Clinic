package com.dh.dentalClinicMVC.configuration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import jakarta.persistence.EntityManager;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.transaction.PlatformTransactionManager;

class DemoResetGuardTest {

  private final ApplicationContextRunner contextRunner =
      new ApplicationContextRunner()
          .withBean(EntityManager.class, () -> mock(EntityManager.class))
          .withBean(PlatformTransactionManager.class, () -> mock(PlatformTransactionManager.class))
          .withBean(DemoSeedService.class, () -> mock(DemoSeedService.class))
          .withBean(DemoModePolicy.class, () -> new DemoModePolicy(true))
          .withUserConfiguration(
              DemoResetSchedulingConfig.class, DemoResetService.class, DemoResetScheduler.class);

  @Test
  void resetServiceRejectsExecutionWhenDemoModeIsDisabled() {
    EntityManager entityManager = mock(EntityManager.class);
    DemoSeedService demoSeedService = mock(DemoSeedService.class);
    DemoResetService service =
        new DemoResetService(
            entityManager,
            demoSeedService,
            DemoModePolicy.disabled(),
            new DemoResetProperties(true, "0 0 4 * * *", "America/Argentina/Buenos_Aires"),
            mock(PlatformTransactionManager.class));

    assertThrows(IllegalStateException.class, service::resetDemoData);
    verifyNoInteractions(entityManager, demoSeedService);
  }

  @Test
  void resetServiceRejectsExecutionWhenResetPropertyIsDisabled() {
    EntityManager entityManager = mock(EntityManager.class);
    DemoSeedService demoSeedService = mock(DemoSeedService.class);
    DemoResetService service =
        new DemoResetService(
            entityManager,
            demoSeedService,
            new DemoModePolicy(true),
            new DemoResetProperties(false, "0 0 4 * * *", "America/Argentina/Buenos_Aires"),
            mock(PlatformTransactionManager.class));

    assertThrows(IllegalStateException.class, service::resetDemoData);
    verifyNoInteractions(entityManager, demoSeedService);
  }

  @Test
  void schedulerRecoversAfterFailureAndSkipsOverlappingRuns() {
    DemoResetService demoResetService = mock(DemoResetService.class);
    DemoResetScheduler scheduler = new DemoResetScheduler(demoResetService);

    doThrow(new RuntimeException("boom")).doNothing().when(demoResetService).resetDemoData();

    assertDoesNotThrow(scheduler::runScheduledReset);
    assertDoesNotThrow(scheduler::runScheduledReset);
    verify(demoResetService, times(2)).resetDemoData();

    DemoResetService reentrantResetService = mock(DemoResetService.class);
    AtomicReference<DemoResetScheduler> schedulerRef = new AtomicReference<>();
    DemoResetScheduler reentrantScheduler = new DemoResetScheduler(reentrantResetService);
    schedulerRef.set(reentrantScheduler);

    doAnswer(
            invocation -> {
              // Simulate a second scheduler tick arriving while the first is still executing.
              schedulerRef.get().runScheduledReset();
              return null;
            })
        .when(reentrantResetService)
        .resetDemoData();

    reentrantScheduler.runScheduledReset();
    verify(reentrantResetService, times(1)).resetDemoData();
  }

  @Test
  void resetBeansAreAbsentInProdWhenDemoModeIsDisabled() {
    contextRunner
        .withInitializer(ctx -> ctx.getEnvironment().setActiveProfiles("prod"))
        .withPropertyValues("app.demo.enabled=false", "app.demo.reset.enabled=true")
        .run(
            context -> {
              assertThat(context).doesNotHaveBean(DemoResetSchedulingConfig.class);
              assertThat(context).doesNotHaveBean(DemoResetService.class);
              assertThat(context).doesNotHaveBean(DemoResetScheduler.class);
            });
  }

  @Test
  void resetBeansAreAbsentInDevEvenWhenBothFlagsAreEnabled() {
    contextRunner
        .withInitializer(ctx -> ctx.getEnvironment().setActiveProfiles("dev"))
        .withPropertyValues("app.demo.enabled=true", "app.demo.reset.enabled=true")
        .run(
            context -> {
              assertThat(context).doesNotHaveBean(DemoResetSchedulingConfig.class);
              assertThat(context).doesNotHaveBean(DemoResetService.class);
              assertThat(context).doesNotHaveBean(DemoResetScheduler.class);
            });
  }

  @Test
  void resetBeansAreAbsentInE2eEvenWhenProdAndFlagsAreEnabled() {
    contextRunner
        .withInitializer(ctx -> ctx.getEnvironment().setActiveProfiles("prod", "e2e"))
        .withPropertyValues("app.demo.enabled=true", "app.demo.reset.enabled=true")
        .run(
            context -> {
              assertThat(context).doesNotHaveBean(DemoResetSchedulingConfig.class);
              assertThat(context).doesNotHaveBean(DemoResetService.class);
              assertThat(context).doesNotHaveBean(DemoResetScheduler.class);
            });
  }

  @Test
  void resetBeansAreRegisteredOnlyInProdNonE2eWhenBothFlagsAreEnabled() {
    contextRunner
        .withInitializer(ctx -> ctx.getEnvironment().setActiveProfiles("prod"))
        .withPropertyValues(
            "app.demo.enabled=true", "app.demo.reset.enabled=true", "app.demo.reset.cron=-")
        .run(
            context -> {
              assertThat(context).hasSingleBean(DemoResetSchedulingConfig.class);
              assertThat(context).hasSingleBean(DemoResetService.class);
              assertThat(context).hasSingleBean(DemoResetScheduler.class);
            });
  }
}
