package com.dh.dentalClinicMVC.configuration;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * Enables Spring task scheduling exclusively when running in {@code prod} (non-{@code e2e}) with
 * both {@code app.demo.enabled=true} and {@code app.demo.reset.enabled=true}.
 */
@Configuration
@Profile("prod & !e2e")
@ConditionalOnProperty(
    name = {"app.demo.enabled", "app.demo.reset.enabled"},
    havingValue = "true")
@EnableScheduling
@EnableConfigurationProperties(DemoResetProperties.class)
public class DemoResetSchedulingConfig {}
