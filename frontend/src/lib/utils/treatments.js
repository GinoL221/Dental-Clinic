export const TREATMENT_DURATIONS = [30, 45, 60, 90];

/**
 * «30 min», «60 o 90 min», «30, 45 o 60 min».
 *
 * @param {number[]} durations
 */
export function formatDurations(durations) {
  const head = durations.slice(0, -1).join(", ");
  const last = durations.at(-1);
  return `${head ? `${head} o ` : ""}${last} min`;
}

/** @param {{ id: number, firstName?: string | null, lastName?: string | null }} dentist */
export function dentistName({ id, firstName, lastName }) {
  return [firstName, lastName].filter(Boolean).join(" ") || `Odontólogo #${id}`;
}
