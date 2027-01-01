package com.dh.dentalClinicMVC.repository;

import com.dh.dentalClinicMVC.entity.AppointmentEvent;
import org.springframework.data.repository.Repository;

/** Append-only on purpose: it offers no way to change or delete an event. */
public interface IAppointmentEventRepository extends Repository<AppointmentEvent, Long> {

  AppointmentEvent save(AppointmentEvent event);
}
