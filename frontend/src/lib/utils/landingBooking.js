/**
 * Pure date/time helpers for the landing quick-booking bar.
 * Delegates all calendar and clock rules to `clinicClock.js` so behavior
 * stays anchored to Buenos Aires time (`America/Argentina/Buenos_Aires`).
 */

import {
  CLINIC_FIRST_START,
  CLINIC_LAST_START,
  CLINIC_SLOT_MINUTES,
  formatClinicDateLong,
  getClinicNowParts,
  getClinicTodayIso,
  getUpcomingClinicWeekdays,
  isClinicWeekend,
  isValidIsoDate,
  parseIsoDateParts,
  timeToMinutes,
} from "./clinicClock.js";

/** @param {number} n */
function pad(n) {
  return String(n).padStart(2, "0");
}

/**
 * Formats an instant as `YYYY-MM-DD` in Buenos Aires clinic time.
 * @param {Date} date
 * @returns {string}
 */
export function toIsoDate(date) {
  return getClinicTodayIso(date);
}

/**
 * Parses a `YYYY-MM-DD` string into a Date anchored at UTC noon (same calendar
 * day in both UTC and Buenos Aires), or null if invalid.
 * @param {string} iso
 * @returns {Date | null}
 */
export function parseIsoDate(iso) {
  const parts = parseIsoDateParts(iso);
  if (!parts) return null;
  return new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0, 0),
  );
}

/**
 * Generates the next `count` clinic weekdays (Monday–Friday) starting from `now`.
 * If clinic time is at or after 17:30, starts from the next day so at least
 * one slot remains available.
 * @param {Date} [now]
 * @param {number} [count]
 * @returns {Array<{ value: string, label: string }>}
 */
export function getUpcomingWeekdays(now = new Date(), count = 4) {
  return getUpcomingClinicWeekdays(now, count);
}

/**
 * Builds half-hour clinic start slots (`08:00` to `17:30` inclusive — 20 slots)
 * for a given ISO date. Filters out elapsed slots when `isoDate` is today in
 * Buenos Aires.
 * @param {string} isoDate
 * @param {Date} [now]
 * @returns {string[]}
 */
export function getTimeSlotsForDate(isoDate, now = new Date()) {
  if (!isValidIsoDate(isoDate)) return [];
  const nowParts = getClinicNowParts(now);
  const isToday = isoDate.trim() === nowParts.isoDate;
  const firstStart = timeToMinutes(CLINIC_FIRST_START);
  const lastStart = timeToMinutes(CLINIC_LAST_START);

  /** @type {string[]} */
  const slots = [];
  for (
    let minutes = firstStart;
    minutes <= lastStart;
    minutes += CLINIC_SLOT_MINUTES
  ) {
    if (isToday && minutes <= nowParts.minutesOfDay) continue;
    const hh = Math.floor(minutes / 60);
    const mm = minutes % 60;
    slots.push(`${pad(hh)}:${pad(mm)}`);
  }
  return slots;
}

/**
 * Validates a chosen date string against clinic rules (Mon–Fri, not in the past
 * in Buenos Aires). Returns an empty string when valid, or a Spanish message.
 * @param {string} isoDate
 * @param {Date} [now]
 * @returns {string}
 */
export function validateBookingDate(isoDate, now = new Date()) {
  if (!isoDate) {
    return "Elegí una fecha de lunes a viernes.";
  }
  if (!isValidIsoDate(isoDate)) {
    return "La fecha ingresada no es válida.";
  }
  const todayIso = getClinicTodayIso(now);
  if (isoDate.trim() < todayIso) {
    return "Elegí una fecha a partir de hoy.";
  }
  if (isClinicWeekend(isoDate)) {
    return "Sábados y domingos no atendemos. Elegí un día de lunes a viernes.";
  }
  return "";
}

/**
 * Formats an ISO date for human-readable confirmation copy.
 * @param {string} isoDate
 * @returns {string}
 */
export function formatBookingDateLong(isoDate) {
  return formatClinicDateLong(isoDate);
}
