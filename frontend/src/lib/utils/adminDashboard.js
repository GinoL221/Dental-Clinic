/**
 * Pure formatting, aggregation, conflict-detection, and sorting helpers for
 * the Stage 5 Administration Operate dashboard and appointments list.
 * All calendar/day arithmetic delegates to `clinicClock.js` so SSR, client,
 * and unit tests agree regardless of host timezone.
 */

import {
  compareAppointmentsAsc,
  formatDentistDisplayName,
  getIsoDayOfWeek,
  parseIsoDateParts,
} from "./clinicClock.js";
import { formatLocalDate } from "./formatters.js";

const SHORT_WEEKDAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const STATUS_ORDER = ["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"];

/** @type {Record<string, string>} */
const STATUS_BAR_CLASSES = {
  SCHEDULED: "admin-bar-scheduled",
  IN_PROGRESS: "admin-bar-progress",
  COMPLETED: "admin-bar-done",
  CANCELLED: "admin-bar-cancel",
};

/** @param {number} n */
function pad2(n) {
  return String(n).padStart(2, "0");
}

/**
 * Formats an ISO date as `"DD/MM"`, or returns the input if invalid.
 * @param {string | null | undefined} iso
 * @returns {string}
 */
export function formatDayMonthShort(iso) {
  const parts = parseIsoDateParts(iso);
  if (!parts) return String(iso || "");
  return `${pad2(parts.day)}/${pad2(parts.month)}`;
}

/**
 * Formats a working-day label for the daily load bar chart.
 * Returns `"Hoy · Lun 28"` when `iso === todayIso`, else `"Mar 29"`.
 * @param {string | null | undefined} iso
 * @param {string | null | undefined} todayIso
 * @returns {string}
 */
export function formatWorkingDayLabel(iso, todayIso) {
  const parts = parseIsoDateParts(iso);
  if (!parts) return String(iso || "");
  const dow = getIsoDayOfWeek(iso);
  const base = `${SHORT_WEEKDAYS[dow]} ${pad2(parts.day)}`;
  return iso === todayIso ? `Hoy · ${base}` : base;
}

/**
 * Formats the day label shown under the tabular time in upcoming rows.
 * @param {string | null | undefined} iso
 * @param {string | null | undefined} todayIso
 * @returns {string}
 */
export function formatUpcomingDayLabel(iso, todayIso) {
  if (!iso) return "";
  if (iso === todayIso) return "Hoy";
  return formatDayMonthShort(iso);
}

/**
 * Builds bar-chart items for the active working-day load chart.
 * @param {Array<{ date?: string, count?: number }> | null | undefined} dailyLoad
 * @param {string | null | undefined} todayIso
 * @returns {Array<{ date: string, label: string, count: number, pct: number, barCls: string, isToday: boolean }>}
 */
export function buildDailyLoadItems(dailyLoad, todayIso) {
  const list = Array.isArray(dailyLoad) ? dailyLoad : [];
  const maxCount = list.reduce(
    (max, item) => Math.max(max, Number(item?.count) || 0),
    0,
  );
  return list.map((item) => {
    const date = String(item?.date || "");
    const count = Number(item?.count) || 0;
    const isToday = Boolean(todayIso && date === todayIso);
    const pct = maxCount > 0 ? Math.round((count / maxCount) * 100) : 0;
    return {
      date,
      label: formatWorkingDayLabel(date, todayIso),
      count,
      pct,
      barCls: isToday ? "admin-bar-today" : "admin-bar-day",
      isToday,
    };
  });
}

/**
 * Builds status breakdown bar items in fixed operational order with share
 * percentages relative to total appointments and bar widths relative to max.
 * @param {Array<{ status?: string, count?: number }> | null | undefined} statusBreakdown
 * @param {(status: string) => string} getLabel
 * @returns {Array<{ status: string, label: string, count: number, pct: number, sharePct: number, valueText: string, barCls: string }>}
 */
export function buildStatusBreakdownItems(statusBreakdown, getLabel) {
  const list = Array.isArray(statusBreakdown) ? statusBreakdown : [];
  /** @type {Record<string, number>} */
  const counts = {};
  for (const item of list) {
    const rawKey = String(item?.status || "");
    const key = rawKey === "CANCELED" ? "CANCELLED" : rawKey;
    if (!key) continue;
    counts[key] = (counts[key] || 0) + (Number(item?.count) || 0);
  }

  const ordered = STATUS_ORDER.map((status) => ({
    status,
    count: counts[status] || 0,
  }));
  const total = ordered.reduce((sum, item) => sum + item.count, 0);
  const maxCount = ordered.reduce((max, item) => Math.max(max, item.count), 0);

  return ordered.map(({ status, count }) => {
    const sharePct = total > 0 ? Math.round((count / total) * 100) : 0;
    const pct = maxCount > 0 ? Math.round((count / maxCount) * 100) : 0;
    return {
      status,
      label: getLabel(status),
      count,
      pct,
      sharePct,
      valueText: `${count} (${sharePct}%)`,
      barCls: STATUS_BAR_CLASSES[status] || "admin-bar-scheduled",
    };
  });
}

/**
 * Builds dentist breakdown bar items with bar widths relative to max count.
 * Preserves `dentistId` (or `null` for the "Otros" overflow bucket) so loops
 * can use collision-safe keys even when two dentists share a full name.
 * @param {Array<{ dentistId?: number | string | null, dentistName?: string, count?: number }> | null | undefined} dentistBreakdown
 * @returns {Array<{ dentistId: number | string | null, dentistName: string, label: string, count: number, pct: number, barCls: string }>}
 */
export function buildDentistBreakdownItems(dentistBreakdown) {
  const list = Array.isArray(dentistBreakdown) ? dentistBreakdown : [];
  const maxCount = list.reduce(
    (max, item) => Math.max(max, Number(item?.count) || 0),
    0,
  );
  return list.map((item) => {
    const label = String(item?.dentistName || "Sin nombre");
    const count = Number(item?.count) || 0;
    const pct = maxCount > 0 ? Math.round((count / maxCount) * 100) : 0;
    return {
      dentistId: item?.dentistId ?? null,
      dentistName: label,
      label,
      count,
      pct,
      barCls: "admin-bar-dentist",
    };
  });
}

/**
 * Checks whether the same dentist already has another `IN_PROGRESS` appointment.
 * Prefers backend-supplied `inProgressByDentist` and falls back to scanning
 * `upcomingAppointments` when the authoritative list is absent/empty.
 * @param {{ id?: number | string, status?: string, dentistId?: number | string | null, dentistName?: string } | null | undefined} appointment
 * @param {Array<{ appointmentId?: number | string, dentistId?: number | string, patientName?: string, date?: string, time?: string, treatmentName?: string | null, durationMinutes?: number | null }> | null | undefined} inProgressByDentist
 * @param {Array<{ id?: number | string, status?: string, dentistId?: number | string | null, dentistName?: string, patientName?: string, date?: string, time?: string, treatmentName?: string | null, durationMinutes?: number | null }> | null | undefined} upcomingAppointments
 * @returns {{ appointmentId: number | string, dentistId: number | string | null, patientName: string, date: string, time: string, treatmentName?: string | null, durationMinutes?: number | null } | null}
 */
export function findActiveConflictForUpcoming(
  appointment,
  inProgressByDentist,
  upcomingAppointments,
) {
  if (!appointment || appointment.status !== "SCHEDULED") return null;

  const hasDentistId =
    appointment.dentistId !== null &&
    appointment.dentistId !== undefined &&
    String(appointment.dentistId) !== "";

  if (Array.isArray(inProgressByDentist) && inProgressByDentist.length > 0) {
    if (!hasDentistId) return null;
    const match = inProgressByDentist.find(
      (item) =>
        String(item?.dentistId) === String(appointment.dentistId) &&
        String(item?.appointmentId) !== String(appointment.id),
    );
    if (match) {
      return {
        appointmentId: match.appointmentId ?? "",
        dentistId: match.dentistId ?? null,
        patientName: String(match.patientName || "otro paciente"),
        date: String(match.date || ""),
        time: String(match.time || ""),
        treatmentName: match.treatmentName,
        durationMinutes: match.durationMinutes,
      };
    }
    return null;
  }

  const upcoming = Array.isArray(upcomingAppointments)
    ? upcomingAppointments
    : [];
  const fallback = upcoming.find((item) => {
    if (!item || item.status !== "IN_PROGRESS") return false;
    if (String(item.id) === String(appointment.id)) return false;
    if (
      hasDentistId &&
      item.dentistId !== null &&
      item.dentistId !== undefined &&
      String(item.dentistId) !== ""
    ) {
      return String(item.dentistId) === String(appointment.dentistId);
    }
    return (
      Boolean(appointment.dentistName) &&
      item.dentistName === appointment.dentistName
    );
  });

  if (!fallback) return null;
  return {
    appointmentId: fallback.id ?? "",
    dentistId: fallback.dentistId ?? null,
    patientName: String(fallback.patientName || "otro paciente"),
    date: String(fallback.date || ""),
    time: String(fallback.time || ""),
    treatmentName: fallback.treatmentName,
    durationMinutes: fallback.durationMinutes,
  };
}

/**
 * Formats a human-readable Spanish summary of the active dashboard filters.
 * @param {{ from?: string | null, to?: string | null, dentistId?: number | string | null } | null | undefined} filters
 * @param {Array<{ id?: number | string, firstName?: string, lastName?: string }> | null | undefined} dentists
 * @returns {string}
 */
export function describeDashboardFilters(filters, dentists) {
  if (!filters) return "";
  /** @type {string[]} */
  const parts = [];
  if (
    filters.dentistId !== null &&
    filters.dentistId !== undefined &&
    String(filters.dentistId) !== ""
  ) {
    const list = Array.isArray(dentists) ? dentists : [];
    const dentist = list.find(
      (d) => String(d?.id) === String(filters.dentistId),
    );
    parts.push(
      dentist
        ? formatDentistDisplayName(dentist)
        : `Odontólogo #${filters.dentistId}`,
    );
  }
  if (filters.from && filters.to) {
    parts.push(
      `${formatDayMonthShort(filters.from)}–${formatDayMonthShort(filters.to)}`,
    );
  } else if (filters.from) {
    parts.push(`Desde ${formatLocalDate(filters.from)}`);
  } else if (filters.to) {
    parts.push(`Hasta ${formatLocalDate(filters.to)}`);
  }
  return parts.join(" · ");
}

/**
 * Sorts appointments for the Admin `/appointments` table:
 * today and upcoming dates ascending first, followed by past dates descending.
 * @template {{ date?: string, time?: string, id?: number | string }} T
 * @param {T[] | null | undefined} appointments
 * @param {string} todayIso
 * @returns {T[]}
 */
export function sortAdminAppointments(appointments, todayIso) {
  const list = Array.isArray(appointments) ? [...appointments] : [];
  const upcoming = list
    .filter((a) => String(a?.date || "") >= todayIso)
    .sort(compareAppointmentsAsc);
  const past = list
    .filter((a) => String(a?.date || "") < todayIso)
    .sort((a, b) => compareAppointmentsAsc(b, a));
  return [...upcoming, ...past];
}
