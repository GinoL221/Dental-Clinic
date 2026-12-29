package com.dh.dentalClinicMVC.configuration;

import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Policy bean for public portfolio demo mode ({@code app.demo.enabled}). Disabled by default; when
 * enabled, protects the public landing demo accounts from password changes and deletion.
 */
@Component
public class DemoModePolicy {

  private static final Set<String> PROTECTED_DEMO_EMAILS =
      Set.of("admin@dentalclinic.com", "maria.gonzalez@dentalclinic.com", "juan.perez@email.com");

  private static final List<String> APPOINTMENT_REASONS =
      List.of("Control de rutina", "Limpieza dental", "Consulta de ortodoncia", "Revisión general");

  private final boolean enabled;

  @Autowired
  public DemoModePolicy(@Value("${app.demo.enabled:false}") boolean enabled) {
    this.enabled = enabled;
  }

  public static DemoModePolicy disabled() {
    return new DemoModePolicy(false);
  }

  public boolean isEnabled() {
    return enabled;
  }

  /** Reasons offered to visitors; empty outside demo mode, where the reason is free text. */
  public List<String> appointmentReasons() {
    return enabled ? APPOINTMENT_REASONS : List.of();
  }

  /**
   * In demo mode an appointment reason must be blank, one of the offered choices, or the value the
   * appointment already had, so stored history never has to be rewritten.
   */
  public void requireAllowedAppointmentReason(
      @Nullable String reason, @Nullable String currentReason) {
    if (!enabled
        || reason == null
        || reason.isBlank()
        || Objects.equals(reason, currentReason)
        || APPOINTMENT_REASONS.contains(reason)) {
      return;
    }
    throw new IllegalArgumentException(
        "En modo demo el motivo debe ser una de las opciones ofrecidas o quedar vacío");
  }

  public boolean isProtectedDemoAccount(String email) {
    if (!enabled || email == null) {
      return false;
    }
    return PROTECTED_DEMO_EMAILS.contains(email.trim().toLowerCase(Locale.ROOT));
  }
}
