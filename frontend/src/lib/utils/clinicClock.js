/**
 * Clinic-local calendar and clock helpers anchored to Buenos Aires time.
 * Mirrors backend `ClinicClock` and `AppointmentScheduleValidator` rules so
 * SSR, client UI, and tests behave identically regardless of host TZ.
 */

export const CLINIC_TIME_ZONE = "America/Argentina/Buenos_Aires";
export const CLINIC_LAST_START = "17:30";

const SHORT_DAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const FULL_DAYS = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
];
const SHORT_MONTHS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];
const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const HHMM_PATTERN = /^(\d{2}):(\d{2})$/;

const clinicNowFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: CLINIC_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** @param {number} n */
function pad2(n) {
  return String(n).padStart(2, "0");
}

/**
 * Returns the current date/time components expressed in clinic local time
 * (`America/Argentina/Buenos_Aires`).
 * @param {Date} [now]
 * @returns {{
 *   year: number,
 *   month: number,
 *   day: number,
 *   hour: number,
 *   minute: number,
 *   isoDate: string,
 *   minutesOfDay: number
 * }}
 */
export function getClinicNowParts(now = new Date()) {
  const parts = clinicNowFormatter.formatToParts(now);
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;

  for (const part of parts) {
    if (part.type === "year") year = Number(part.value);
    else if (part.type === "month") month = Number(part.value);
    else if (part.type === "day") day = Number(part.value);
    else if (part.type === "hour") hour = Number(part.value);
    else if (part.type === "minute") minute = Number(part.value);
  }

  if (hour === 24) hour = 0;
  const isoDate = `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
  return {
    year,
    month,
    day,
    hour,
    minute,
    isoDate,
    minutesOfDay: hour * 60 + minute,
  };
}

/**
 * Returns today's calendar date (`YYYY-MM-DD`) in Buenos Aires.
 * @param {Date} [now]
 * @returns {string}
 */
export function getClinicTodayIso(now = new Date()) {
  return getClinicNowParts(now).isoDate;
}

/**
 * Parses and validates a calendar date (`YYYY-MM-DD`).
 * @param {string | null | undefined} iso
 * @returns {{ year: number, month: number, day: number } | null}
 */
export function parseIsoDateParts(iso) {
  if (typeof iso !== "string") return null;
  const match = ISO_DATE_PATTERN.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * Returns true if `iso` represents a valid calendar date (`YYYY-MM-DD`).
 * @param {string | null | undefined} iso
 * @returns {boolean}
 */
export function isValidIsoDate(iso) {
  return parseIsoDateParts(iso) !== null;
}

/**
 * Returns the day of week (0 = Sunday .. 6 = Saturday) for an ISO date,
 * or -1 when invalid. Immune to host timezone.
 * @param {string | null | undefined} iso
 * @returns {number}
 */
export function getIsoDayOfWeek(iso) {
  const parts = parseIsoDateParts(iso);
  if (!parts) return -1;
  return new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0),
  ).getUTCDay();
}

/**
 * Adds `deltaDays` to an ISO calendar date using pure UTC calendar arithmetic.
 * Returns `""` when `iso` or `deltaDays` is invalid.
 * @param {string | null | undefined} iso
 * @param {number} deltaDays
 * @returns {string}
 */
export function addClinicDays(iso, deltaDays) {
  const parts = parseIsoDateParts(iso);
  if (!parts || !Number.isFinite(deltaDays)) return "";
  const shifted = new Date(
    Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day + Math.trunc(deltaDays),
      12,
      0,
      0,
    ),
  );
  return `${String(shifted.getUTCFullYear()).padStart(4, "0")}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
}

/**
 * Returns true when `iso` falls on Saturday or Sunday.
 * @param {string | null | undefined} iso
 * @returns {boolean}
 */
export function isClinicWeekend(iso) {
  const dow = getIsoDayOfWeek(iso);
  return dow === 0 || dow === 6;
}

/**
 * Parses a strict `HH:mm` string (00..23, 00..59) into minutes since midnight.
 * Returns `NaN` when invalid.
 * @param {string | null | undefined} hhmm
 * @returns {number}
 */
export function timeToMinutes(hhmm) {
  if (typeof hhmm !== "string") return Number.NaN;
  const match = HHMM_PATTERN.exec(hhmm.trim());
  if (!match) return Number.NaN;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return Number.NaN;
  return hour * 60 + minute;
}

/**
 * Returns true when `(dateIso, timeHHmm)` is strictly in the future relative
 * to current clinic time in Buenos Aires. Mirrors backend `ClinicClock`.
 * @param {string | null | undefined} dateIso
 * @param {string | null | undefined} timeHHmm
 * @param {Date} [now]
 * @returns {boolean}
 */
export function isFutureClinicAppointment(dateIso, timeHHmm, now = new Date()) {
  if (typeof dateIso !== "string" || !isValidIsoDate(dateIso)) return false;
  const timeMinutes = timeToMinutes(timeHHmm);
  if (Number.isNaN(timeMinutes)) return false;

  const trimmedDate = dateIso.trim();
  const nowParts = getClinicNowParts(now);
  return (
    trimmedDate > nowParts.isoDate ||
    (trimmedDate === nowParts.isoDate && timeMinutes > nowParts.minutesOfDay)
  );
}

/**
 * Returns true when an appointment is SCHEDULED and strictly in the future.
 * @param {{ status?: string, date?: string, time?: string } | null | undefined} appt
 * @param {Date} [now]
 * @returns {boolean}
 */
export function isUpcomingPatientAppointment(appt, now = new Date()) {
  return (
    appt?.status === "SCHEDULED" &&
    isFutureClinicAppointment(appt.date, appt.time, now)
  );
}

/**
 * Returns whether a scheduled appointment starts at least one hour from now.
 * @param {{ status?: string, date?: string, time?: string } | null | undefined} appt
 * @param {Date} [now]
 * @returns {boolean}
 */
export function canPatientCancelAppointment(appt, now = new Date()) {
  if (appt?.status !== "SCHEDULED") return false;
  const date = parseIsoDateParts(appt.date);
  const minutes = timeToMinutes(appt.time);
  if (!date || Number.isNaN(minutes) || !Number.isFinite(now.getTime())) {
    return false;
  }
  const start = Date.UTC(date.year, date.month - 1, date.day, 3, minutes);
  return start - now.getTime() >= 60 * 60 * 1000;
}

/**
 * Deterministic comparator by `(date, time, id)`.
 * @param {{ date?: string, time?: string, id?: string | number } | null | undefined} a
 * @param {{ date?: string, time?: string, id?: string | number } | null | undefined} b
 * @returns {number}
 */
export function compareAppointmentsAsc(a, b) {
  const dateA = String(a?.date || "");
  const dateB = String(b?.date || "");
  if (dateA !== dateB) return dateA < dateB ? -1 : 1;

  const timeA = String(a?.time || "");
  const timeB = String(b?.time || "");
  if (timeA !== timeB) return timeA < timeB ? -1 : 1;

  const idA = a?.id;
  const idB = b?.id;
  if (typeof idA === "number" && typeof idB === "number" && idA !== idB) {
    return idA - idB;
  }
  const strIdA = String(idA ?? "");
  const strIdB = String(idB ?? "");
  if (strIdA !== strIdB) return strIdA < strIdB ? -1 : 1;
  return 0;
}

/**
 * Reverse deterministic comparator by `(date, time, id)`.
 * @param {{ date?: string, time?: string, id?: string | number } | null | undefined} a
 * @param {{ date?: string, time?: string, id?: string | number } | null | undefined} b
 * @returns {number}
 */
export function compareAppointmentsDesc(a, b) {
  return compareAppointmentsAsc(b, a);
}

/**
 * Formats an ISO date as `"lunes 28 de diciembre"`, or returns `iso` when invalid.
 * @param {string} iso
 * @returns {string}
 */
export function formatClinicDateLong(iso) {
  const parts = parseIsoDateParts(iso);
  if (!parts) return iso;
  const dow = getIsoDayOfWeek(iso);
  return `${FULL_DAYS[dow]} ${parts.day} de ${MONTHS[parts.month - 1]}`;
}

/**
 * Formats an ISO date as `"28 de diciembre de 2026"`, or returns `iso` when invalid.
 * @param {string} iso
 * @returns {string}
 */
export function formatClinicDateFull(iso) {
  const parts = parseIsoDateParts(iso);
  if (!parts) return iso;
  return `${parts.day} de ${MONTHS[parts.month - 1]} de ${parts.year}`;
}

/**
 * Returns structured Spanish display parts for an ISO date, or null if invalid.
 * @param {string | null | undefined} iso
 * @returns {{ dayNumber: number, weekdayLong: string, monthLong: string, year: number } | null}
 */
export function getClinicDateDisplayParts(iso) {
  const parts = parseIsoDateParts(iso);
  if (!parts) return null;
  const dow = getIsoDayOfWeek(iso);
  const weekday = FULL_DAYS[dow];
  return {
    dayNumber: parts.day,
    weekdayLong: weekday.charAt(0).toUpperCase() + weekday.slice(1),
    monthLong: MONTHS[parts.month - 1],
    year: parts.year,
  };
}

/**
 * Generates the next `count` clinic weekdays (Mon–Fri) anchored in Buenos Aires.
 * If clinic time is at or after `17:30`, starts on the following day so at
 * least one bookable slot remains available.
 * @param {Date} [now]
 * @param {number} [count]
 * @returns {Array<{
 *   value: string,
 *   label: string,
 *   shortWeekday: string,
 *   dayNumber: number,
 *   shortMonth: string,
 *   longLabel: string
 * }>}
 */
export function getUpcomingClinicWeekdays(now = new Date(), count = 8) {
  const nowParts = getClinicNowParts(now);
  let cursorIso = nowParts.isoDate;
  if (nowParts.minutesOfDay >= timeToMinutes(CLINIC_LAST_START)) {
    cursorIso = addClinicDays(cursorIso, 1);
  }

  /**
   * @type {Array<{
   *   value: string,
   *   label: string,
   *   shortWeekday: string,
   *   dayNumber: number,
   *   shortMonth: string,
   *   longLabel: string
   * }>}
   */
  const out = [];
  while (out.length < count && cursorIso) {
    const dow = getIsoDayOfWeek(cursorIso);
    if (dow !== 0 && dow !== 6) {
      const parts = parseIsoDateParts(cursorIso);
      if (parts) {
        const shortWeekday = SHORT_DAYS[dow];
        out.push({
          value: cursorIso,
          label: `${shortWeekday} ${parts.day}`,
          shortWeekday,
          dayNumber: parts.day,
          shortMonth: SHORT_MONTHS[parts.month - 1],
          longLabel: formatClinicDateLong(cursorIso),
        });
      }
    }
    cursorIso = addClinicDays(cursorIso, 1);
  }
  return out;
}

/**
 * Returns the next Monday–Friday ISO date strictly after `iso`, or `""` if invalid.
 * @param {string | null | undefined} iso
 * @returns {string}
 */
export function nextClinicWeekdayAfter(iso) {
  let cursor = addClinicDays(iso, 1);
  if (!cursor) return "";
  while (isClinicWeekend(cursor)) {
    cursor = addClinicDays(cursor, 1);
  }
  return cursor;
}

/**
 * Formats a dentist display name safely without inventing missing parts.
 * @param {{ id?: string | number, firstName?: string, lastName?: string } | null | undefined} dentist
 * @returns {string}
 */
export function formatDentistDisplayName(dentist) {
  if (!dentist) return "Odontólogo";
  const fullName = [dentist.firstName, dentist.lastName]
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter(Boolean)
    .join(" ");
  if (fullName) return `Dr/a. ${fullName}`;
  if (
    dentist.id !== undefined &&
    dentist.id !== null &&
    String(dentist.id) !== ""
  ) {
    return `Odontólogo #${dentist.id}`;
  }
  return "Odontólogo";
}

/**
 * Joins a dentist's specialty names with `", "`, or `""` when none exist.
 * @param {{ specialties?: Array<{ name?: string | null } | null | undefined> | null } | null | undefined} dentist
 * @returns {string}
 */
export function formatDentistSpecialties(dentist) {
  if (!Array.isArray(dentist?.specialties)) return "";
  return dentist.specialties
    .map((s) => (typeof s?.name === "string" ? s.name.trim() : ""))
    .filter(Boolean)
    .join(", ");
}
