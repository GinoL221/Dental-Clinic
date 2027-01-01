/** Appointments made before treatments existed last this long. */
export const DEFAULT_DURATION_MINUTES = 30;

export const CATALOGUE_UNAVAILABLE_MESSAGE =
  "No pudimos cargar las prestaciones.";

/** The clinic closes at 18:00. */
const CLOSING_MINUTES = 18 * 60;

/** @param {number} minutes */
function toClock(minutes) {
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/**
 * «10:00–10:45».
 *
 * @param {string} start `HH:mm`
 * @param {number} duration minutes
 */
export function formatTimeRange(start, duration) {
  const [hours, minutes] = start.split(":").map(Number);
  return `${start}–${toClock(hours * 60 + minutes + duration)}`;
}

export const NO_TREATMENT_LABEL = "Sin prestación registrada";

/**
 * How every view names the treatment of an appointment.
 *
 * @param {{ treatmentName?: string | null }} appointment
 */
export function appointmentTreatment(appointment) {
  return appointment.treatmentName || NO_TREATMENT_LABEL;
}

/**
 * «10:00–10:45» from the stored duration, or empty without a start.
 *
 * @param {{ time?: string, durationMinutes?: number | null }} appointment
 */
export function appointmentRange({ time, durationMinutes }) {
  return time
    ? formatTimeRange(time, durationMinutes || DEFAULT_DURATION_MINUTES)
    : "";
}

/** @param {number} duration minutes */
export function latestStart(duration) {
  return toClock(CLOSING_MINUTES - duration);
}

/**
 * @template {{ specialty: { id: number, name: string } }} T
 * @param {T[]} treatments
 * @returns {{ id: number, name: string, items: T[] }[]}
 */
export function groupBySpecialty(treatments) {
  /** @type {Map<number, { id: number, name: string, items: T[] }>} */
  const groups = new Map();
  for (const treatment of treatments) {
    const { id, name } = treatment.specialty;
    const group = groups.get(id) ?? { id, name, items: [] };
    group.items.push(treatment);
    groups.set(id, group);
  }
  return [...groups.values()].sort((a, b) =>
    a.name.localeCompare(b.name, "es"),
  );
}

/**
 * The only duration a treatment has, or the chosen one among several.
 *
 * @param {{ durations: number[] } | undefined} treatment
 * @param {string} chosen
 * @returns {number | null}
 */
export function durationFor(treatment, chosen) {
  if (!treatment) return null;
  if (treatment.durations.length === 1) return treatment.durations[0];
  return treatment.durations.find((d) => String(d) === chosen) ?? null;
}

/**
 * Address of the free start times, through the app's own proxy.
 *
 * @param {Record<string, string | number | null | undefined>} params
 */
export function availabilityUrl(params) {
  const query = Object.entries(params)
    .filter(
      ([, value]) => value !== "" && value !== null && value !== undefined,
    )
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)
    .join("&");
  return `/api/appointments/availability?${query}`;
}

/**
 * What a screen reader hears when the free times change.
 *
 * @param {{ loading: boolean, ready: boolean, slots: string[] }} state
 * @param {number | null} duration
 * @param {string} dropped A chosen start that is no longer free.
 */
export function slotAnnouncement({ loading, ready, slots }, duration, dropped) {
  if (loading) return "Buscando horarios libres…";
  if (!ready) return "";
  let count = `${slots.length} horarios libres de ${duration} min.`;
  if (slots.length === 1) count = `1 horario libre de ${duration} min.`;
  if (slots.length === 0) {
    count = `No quedan horarios libres de ${duration} min para ese día.`;
  }
  return dropped
    ? `El horario de las ${dropped} ya no está libre. Elegí otro. ${count}`
    : count;
}
