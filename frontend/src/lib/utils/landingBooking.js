/**
 * Pure date/time helpers for the landing quick-booking bar.
 * Uses local calendar components to avoid UTC midnight drift.
 */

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

/** @param {number} n */
function pad(n) {
  return String(n).padStart(2, "0");
}

/** @param {Date} date */
export function toIsoDate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Parse a YYYY-MM-DD string into a local Date at noon, or null if invalid.
 * @param {string} iso
 * @returns {Date | null}
 */
export function parseIsoDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  ) {
    return null;
  }
  return d;
}

/**
 * Generate the next N clinic weekdays (Monday–Friday) starting from `now`.
 * If `now` is after 17:30 on a weekday, starts from the next day so at least
 * one slot remains available.
 * @param {Date} [now]
 * @param {number} [count]
 * @returns {Array<{ value: string, label: string }>}
 */
export function getUpcomingWeekdays(now = new Date(), count = 4) {
  const cursor = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    12,
    0,
    0,
    0,
  );
  if (now.getHours() > 17 || (now.getHours() === 17 && now.getMinutes() > 30)) {
    cursor.setDate(cursor.getDate() + 1);
  }

  /** @type {Array<{ value: string, label: string }>} */
  const out = [];
  while (out.length < count) {
    const dow = cursor.getDay();
    if (dow !== 0 && dow !== 6) {
      out.push({
        value: toIsoDate(cursor),
        label: `${SHORT_DAYS[dow]} ${cursor.getDate()}`,
      });
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}

/**
 * Build half-hour clinic slots (08:00 to 18:00) for a given ISO date.
 * Filters out past slots when `isoDate` is today.
 * @param {string} isoDate
 * @param {Date} [now]
 * @returns {string[]}
 */
export function getTimeSlotsForDate(isoDate, now = new Date()) {
  const isToday = isoDate === toIsoDate(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  /** @type {string[]} */
  const slots = [];
  for (let minutes = 8 * 60; minutes <= 18 * 60; minutes += 30) {
    if (isToday && minutes <= nowMinutes) continue;
    const hh = Math.floor(minutes / 60);
    const mm = minutes % 60;
    slots.push(`${pad(hh)}:${pad(mm)}`);
  }
  return slots;
}

/**
 * Validate a chosen date string against clinic rules (Mon–Fri, not in the past).
 * Returns an empty string when valid, or a Spanish user-facing error message.
 * @param {string} isoDate
 * @param {Date} [now]
 * @returns {string}
 */
export function validateBookingDate(isoDate, now = new Date()) {
  if (!isoDate) {
    return "Elegí una fecha de lunes a viernes.";
  }
  const parsed = parseIsoDate(isoDate);
  if (!parsed) {
    return "La fecha ingresada no es válida.";
  }
  const todayIso = toIsoDate(now);
  if (isoDate < todayIso) {
    return "Elegí una fecha a partir de hoy.";
  }
  const dow = parsed.getDay();
  if (dow === 0 || dow === 6) {
    return "Sábados y domingos no atendemos. Elegí un día de lunes a viernes.";
  }
  return "";
}

/**
 * Format an ISO date for human-readable confirmation copy.
 * @param {string} isoDate
 * @returns {string}
 */
export function formatBookingDateLong(isoDate) {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) return isoDate;
  return `${FULL_DAYS[parsed.getDay()]} ${parsed.getDate()} de ${MONTHS[parsed.getMonth()]}`;
}
