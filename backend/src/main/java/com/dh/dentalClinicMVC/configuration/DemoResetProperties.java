package com.dh.dentalClinicMVC.configuration;

import jakarta.validation.constraints.NotBlank;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/** Configuration properties for the opt-in scheduled demo dataset reset. */
@Validated
@ConfigurationProperties(prefix = "app.demo.reset")
public record DemoResetProperties(
    @DefaultValue("false") boolean enabled,
    @NotBlank @DefaultValue("0 0 4 * * *") String cron,
    @NotBlank @DefaultValue("America/Argentina/Buenos_Aires") String zone) {}
