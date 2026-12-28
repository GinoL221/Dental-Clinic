import {
  compareAppointmentsAsc,
  getClinicDateDisplayParts,
  getClinicTodayIso,
} from "./clinicClock.js";

/**
 * Statuses that can be targeted by dentist operational transitions.
 * @type {readonly string[]}
 */
export const ALLOWED_DENTIST_STATUSES = [
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
];

/**
 * Normalizes legacy status spelling (`CANCELED` -> `CANCELLED`).
 * @param {string | null | undefined} status
 * @returns {string}
 */
function normalizeStatus(status) {
  if (status === "CANCELED") return "CANCELLED";
  return typeof status === "string" ? status : "";
}

/**
 * Returns the first IN_PROGRESS appointment excluding `excludeId` when given.
 * Mirrors the backend's global per-dentist single-IN_PROGRESS invariant.
 * @param {Array<Record<string, any>> | null | undefined} appointments
 * @param {string | number | null | undefined} [excludeId]
 * @returns {Record<string, any> | null}
 */
export function findInProgressAppointment(appointments, excludeId = null) {
  if (!Array.isArray(appointments)) return null;
  const excludeKey =
    excludeId !== null && excludeId !== undefined ? String(excludeId) : null;
  return (
    appointments.find(
      (appt) =>
        appt?.status === "IN_PROGRESS" &&
        (excludeKey === null || String(appt.id) !== excludeKey),
    ) ?? null
  );
}

/**
 * Returns true when an appointment status is terminal (`COMPLETED` or `CANCELLED`).
 * @param {string | null | undefined} status
 * @returns {boolean}
 */
export function isTerminalAppointmentStatus(status) {
  const normalized = normalizeStatus(status);
  return normalized === "COMPLETED" || normalized === "CANCELLED";
}

/**
 * Sorts Dentist `Agenda` rows operationally:
 * 1) Any `IN_PROGRESS` appointment first (even from prior days, ascending),
 * 2) Today and upcoming dates ascending,
 * 3) Past dates descending.
 * @param {Array<Record<string, any>> | null | undefined} appointments
 * @param {string} todayIso
 * @returns {Array<Record<string, any>>}
 */
export function sortDentistAgenda(appointments, todayIso) {
  const list = Array.isArray(appointments) ? [...appointments] : [];
  const inProgress = list
    .filter((a) => normalizeStatus(a?.status) === "IN_PROGRESS")
    .sort(compareAppointmentsAsc);
  const rest = list.filter((a) => normalizeStatus(a?.status) !== "IN_PROGRESS");
  const upcoming = rest
    .filter((a) => String(a?.date || "") >= todayIso)
    .sort(compareAppointmentsAsc);
  const past = rest
    .filter((a) => String(a?.date || "") < todayIso)
    .sort((a, b) => compareAppointmentsAsc(b, a));
  return [...inProgress, ...upcoming, ...past];
}

/**
 * Builds the Buenos Aires clinical day snapshot for the Dentist Home (`Hoy`).
 * @param {Array<Record<string, any>> | null | undefined} appointments
 * @param {Date} [clinicNow]
 * @returns {{
 *   todayIso: string,
 *   todays: Array<Record<string, any>>,
 *   counts: {
 *     total: number,
 *     scheduled: number,
 *     inProgress: number,
 *     completed: number,
 *     cancelled: number
 *   },
 *   spotlight: Record<string, any> | null,
 *   rest: Array<Record<string, any>>,
 *   activeInProgress: Record<string, any> | null,
 *   lingeringInProgress: Record<string, any> | null
 * }}
 */
export function getDentistDaySnapshot(appointments, clinicNow = new Date()) {
  const list = Array.isArray(appointments) ? appointments : [];
  const todayIso = getClinicTodayIso(clinicNow);
  const todays = list
    .filter((appt) => appt?.date === todayIso)
    .sort(compareAppointmentsAsc);

  const counts = {
    total: todays.length,
    scheduled: 0,
    inProgress: 0,
    completed: 0,
    cancelled: 0,
  };

  for (const appt of todays) {
    const normalized = normalizeStatus(appt?.status);
    if (normalized === "SCHEDULED") counts.scheduled += 1;
    else if (normalized === "IN_PROGRESS") counts.inProgress += 1;
    else if (normalized === "COMPLETED") counts.completed += 1;
    else if (normalized === "CANCELLED") counts.cancelled += 1;
  }

  const spotlight =
    todays.find((appt) => appt?.status === "IN_PROGRESS") ??
    todays.find((appt) => appt?.status === "SCHEDULED") ??
    null;

  const rest = spotlight
    ? todays.filter((appt) => String(appt.id) !== String(spotlight.id))
    : todays;

  const activeInProgress = findInProgressAppointment(list);
  const lingeringInProgress =
    activeInProgress && activeInProgress.date !== todayIso
      ? activeInProgress
      : null;

  return {
    todayIso,
    todays,
    counts,
    spotlight,
    rest,
    activeInProgress,
    lingeringInProgress,
  };
}

/**
 * Returns the 1-click operational actions available for an appointment.
 * Demotes `Iniciar` from primary to outline while another appointment is active.
 * @param {{ status?: string | null } | null | undefined} appointment
 * @param {boolean} hasOtherInProgress
 * @returns {Array<{
 *   status: "IN_PROGRESS" | "COMPLETED" | "CANCELLED",
 *   label: string,
 *   icon: string | null,
 *   variant: "primary" | "outline" | "danger-outline",
 *   isCancelDialog?: boolean
 * }>}
 */
export function getDentistQuickActions(appointment, hasOtherInProgress) {
  const status = normalizeStatus(appointment?.status);
  if (status === "SCHEDULED") {
    return [
      {
        status: "IN_PROGRESS",
        label: "Iniciar",
        icon: "bi-play-fill",
        variant: hasOtherInProgress ? "outline" : "primary",
      },
      {
        status: "COMPLETED",
        label: "Completar",
        icon: "bi-check-lg",
        variant: "outline",
      },
      {
        status: "CANCELLED",
        label: "Cancelar",
        icon: null,
        variant: "danger-outline",
        isCancelDialog: true,
      },
    ];
  }
  if (status === "IN_PROGRESS") {
    return [
      {
        status: "COMPLETED",
        label: "Completar",
        icon: "bi-check-lg",
        variant: "primary",
      },
      {
        status: "CANCELLED",
        label: "Cancelar",
        icon: null,
        variant: "danger-outline",
        isCancelDialog: true,
      },
    ];
  }
  return [];
}

/**
 * Returns CSS class, Bootstrap Icon name, and Spanish label for a status chip.
 * @param {string | null | undefined} status
 * @returns {{ cls: string, icon: string, label: string }}
 */
export function getDentistStatusChipMeta(status) {
  const normalized = normalizeStatus(status);
  if (normalized === "SCHEDULED") {
    return {
      cls: "dentist-chip-scheduled",
      icon: "bi-clock",
      label: "Programado",
    };
  }
  if (normalized === "IN_PROGRESS") {
    return {
      cls: "dentist-chip-progress",
      icon: "bi-play-fill",
      label: "En curso",
    };
  }
  if (normalized === "COMPLETED") {
    return {
      cls: "dentist-chip-done",
      icon: "bi-check-lg",
      label: "Completado",
    };
  }
  if (normalized === "CANCELLED") {
    return {
      cls: "dentist-chip-cancel",
      icon: "bi-slash-circle",
      label: "Cancelado",
    };
  }
  return {
    cls: "dentist-chip-neutral",
    icon: "bi-calendar-event",
    label: status || "Sin estado",
  };
}

/**
 * Returns the confirmation banner message for a completed status transition.
 * @param {string | null | undefined} status
 * @returns {string}
 */
export function getDentistStatusSuccessMessage(status) {
  const normalized = normalizeStatus(status);
  if (normalized === "IN_PROGRESS") {
    return "Turno iniciado. Ya figura en curso.";
  }
  if (normalized === "COMPLETED") {
    return "Turno marcado como completado.";
  }
  if (normalized === "CANCELLED") {
    return "Turno cancelado. El horario quedó libre.";
  }
  return "Estado del turno actualizado.";
}

/**
 * Formats the Buenos Aires current date as `"Lunes 28 de diciembre de 2026"`.
 * @param {Date} [clinicNow]
 * @returns {string}
 */
export function formatClinicTodayHeading(clinicNow = new Date()) {
  const todayIso = getClinicTodayIso(clinicNow);
  const parts = getClinicDateDisplayParts(todayIso);
  if (!parts) return todayIso;
  return `${parts.weekdayLong} ${parts.dayNumber} de ${parts.monthLong} de ${parts.year}`;
}
