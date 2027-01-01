package com.dh.dentalClinicMVC.service.impl;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.entity.AppointmentEvent;
import com.dh.dentalClinicMVC.entity.AppointmentSnapshot;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.exception.InvalidPrincipalRoleException;
import com.dh.dentalClinicMVC.repository.IAppointmentEventRepository;
import org.jspecify.annotations.Nullable;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Appends one history event inside the transaction that changes the appointment. */
@Component
public class AppointmentEventRecorder {
  private final IAppointmentEventRepository repository;
  private final ClinicClock clock;

  public AppointmentEventRecorder(IAppointmentEventRepository repository, ClinicClock clock) {
    this.repository = repository;
    this.clock = clock;
  }

  @Transactional(propagation = Propagation.MANDATORY)
  public void record(
      Long id,
      AppointmentEvent.Action action,
      @Nullable AppointmentSnapshot oldSnapshot,
      @Nullable AppointmentSnapshot newSnapshot,
      boolean reasonChanged) {
    record(id, action, oldSnapshot, newSnapshot, reasonChanged, null);
  }

  /**
   * {@code channel}: how the patient asked staff; the patient's own operations are always online.
   */
  @Transactional(propagation = Propagation.MANDATORY)
  public void record(
      Long id,
      AppointmentEvent.Action action,
      @Nullable AppointmentSnapshot oldSnapshot,
      @Nullable AppointmentSnapshot newSnapshot,
      boolean reasonChanged,
      AppointmentEvent.@Nullable Channel channel) {
    var auth = SecurityContextHolder.getContext().getAuthentication();
    if (auth == null
        || !auth.isAuthenticated()
        || auth.getName() == null
        || auth.getName().isBlank()) {
      throw new InvalidPrincipalRoleException();
    }
    var authorities = auth.getAuthorities().stream().map(a -> a.getAuthority()).distinct().toList();
    if (authorities.size() != 1 || !authorities.get(0).startsWith("ROLE_")) {
      throw new InvalidPrincipalRoleException();
    }
    Role role;
    try {
      role = Role.valueOf(authorities.get(0).substring(5));
    } catch (IllegalArgumentException e) {
      throw new InvalidPrincipalRoleException();
    }
    Long actorId = auth.getPrincipal() instanceof User user ? user.getId() : null;
    repository.save(
        new AppointmentEvent(
            id,
            clock.now(),
            action,
            actorId,
            auth.getName(),
            role,
            role == Role.PATIENT ? AppointmentEvent.Channel.ONLINE : channel,
            reasonChanged,
            oldSnapshot,
            newSnapshot));
  }
}
