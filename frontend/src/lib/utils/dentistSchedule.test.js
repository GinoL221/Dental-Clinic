import { describe, expect, it } from "vitest";
import {
  ALLOWED_DENTIST_STATUSES,
  findInProgressAppointment,
  formatClinicTodayHeading,
  getDentistDaySnapshot,
  getDentistQuickActions,
  getDentistStatusChipMeta,
  getDentistStatusSuccessMessage,
  isTerminalAppointmentStatus,
  sortDentistAgenda,
} from "./dentistSchedule.js";

describe("dentistSchedule helpers", () => {
  it("exports allowed dentist target statuses", () => {
    expect(ALLOWED_DENTIST_STATUSES).toEqual([
      "IN_PROGRESS",
      "COMPLETED",
      "CANCELLED",
    ]);
  });

  describe("findInProgressAppointment", () => {
    it("returns null for empty or non-array inputs", () => {
      expect(findInProgressAppointment(null)).toBeNull();
      expect(findInProgressAppointment([])).toBeNull();
    });

    it("finds IN_PROGRESS appointment and honors excludeId", () => {
      const list = [
        { id: 1, status: "SCHEDULED" },
        { id: 2, status: "IN_PROGRESS" },
        { id: 3, status: "COMPLETED" },
      ];
      expect(findInProgressAppointment(list)).toEqual({
        id: 2,
        status: "IN_PROGRESS",
      });
      expect(findInProgressAppointment(list, "2")).toBeNull();
      expect(findInProgressAppointment(list, 1)).toEqual({
        id: 2,
        status: "IN_PROGRESS",
      });
    });
  });

  describe("getDentistDaySnapshot", () => {
    it("filters by Buenos Aires date, counts statuses, and prioritizes IN_PROGRESS spotlight", () => {
      // 2026-12-28T01:30:00Z is 2026-12-27 22:30 in Buenos Aires (UTC-3)
      const clinicNow = new Date("2026-12-28T13:00:00Z"); // 2026-12-28 10:00 ART
      const appointments = [
        { id: 1, date: "2026-12-28", time: "11:00", status: "SCHEDULED" },
        { id: 2, date: "2026-12-28", time: "09:00", status: "COMPLETED" },
        { id: 3, date: "2026-12-28", time: "10:00", status: "IN_PROGRESS" },
        { id: 4, date: "2026-12-28", time: "14:00", status: "CANCELED" },
        { id: 5, date: "2026-12-29", time: "08:30", status: "SCHEDULED" },
      ];

      const snap = getDentistDaySnapshot(appointments, clinicNow);
      expect(snap.todayIso).toBe("2026-12-28");
      expect(snap.todays.map((a) => a.id)).toEqual([2, 3, 1, 4]);
      expect(snap.counts).toEqual({
        total: 4,
        scheduled: 1,
        inProgress: 1,
        completed: 1,
        cancelled: 1,
      });
      expect(snap.spotlight?.id).toBe(3);
      expect(snap.rest.map((a) => a.id)).toEqual([2, 1, 4]);
      expect(snap.activeInProgress?.id).toBe(3);
    });

    it("falls back to first SCHEDULED today when no IN_PROGRESS is today, while surfacing activeInProgress from another day", () => {
      const clinicNow = new Date("2026-12-28T13:00:00Z");
      const appointments = [
        { id: 10, date: "2026-12-27", time: "16:00", status: "IN_PROGRESS" },
        { id: 11, date: "2026-12-28", time: "10:30", status: "SCHEDULED" },
        { id: 12, date: "2026-12-28", time: "09:00", status: "COMPLETED" },
      ];

      const snap = getDentistDaySnapshot(appointments, clinicNow);
      expect(snap.spotlight?.id).toBe(11);
      expect(snap.rest.map((a) => a.id)).toEqual([12]);
      expect(snap.activeInProgress?.id).toBe(10);
      expect(snap.lingeringInProgress?.id).toBe(10);
    });

    it("returns null lingeringInProgress when active IN_PROGRESS is today", () => {
      const clinicNow = new Date("2026-12-28T13:00:00Z");
      const appointments = [
        { id: 3, date: "2026-12-28", time: "10:00", status: "IN_PROGRESS" },
      ];
      const snap = getDentistDaySnapshot(appointments, clinicNow);
      expect(snap.activeInProgress?.id).toBe(3);
      expect(snap.lingeringInProgress).toBeNull();
    });

    it("surfaces lingeringInProgress even when today has zero appointments", () => {
      const clinicNow = new Date("2026-12-28T13:00:00Z");
      const appointments = [
        { id: 9, date: "2026-12-27", time: "09:00", status: "IN_PROGRESS" },
        { id: 10, date: "2026-12-29", time: "09:00", status: "SCHEDULED" },
      ];
      const snap = getDentistDaySnapshot(appointments, clinicNow);
      expect(snap.todays).toEqual([]);
      expect(snap.lingeringInProgress?.id).toBe(9);
    });

    it("returns null spotlight when today only has terminal appointments", () => {
      const clinicNow = new Date("2026-12-28T13:00:00Z");
      const appointments = [
        { id: 1, date: "2026-12-28", time: "09:00", status: "COMPLETED" },
      ];
      const snap = getDentistDaySnapshot(appointments, clinicNow);
      expect(snap.spotlight).toBeNull();
      expect(snap.rest.map((a) => a.id)).toEqual([1]);
    });
  });

  describe("getDentistQuickActions", () => {
    it("renders primary Iniciar for SCHEDULED when no other turn is in progress", () => {
      const actions = getDentistQuickActions({ status: "SCHEDULED" }, false);
      expect(actions).toEqual([
        {
          status: "IN_PROGRESS",
          label: "Iniciar",
          icon: "bi-play-fill",
          variant: "primary",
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
      ]);
    });

    it("demotes Iniciar to outline while another appointment is IN_PROGRESS", () => {
      const actions = getDentistQuickActions({ status: "SCHEDULED" }, true);
      expect(actions[0].variant).toBe("outline");
    });

    it("returns Completar (primary) and Cancelar for IN_PROGRESS", () => {
      const actions = getDentistQuickActions({ status: "IN_PROGRESS" }, false);
      expect(actions.map((a) => [a.status, a.variant])).toEqual([
        ["COMPLETED", "primary"],
        ["CANCELLED", "danger-outline"],
      ]);
    });

    it("returns empty array for terminal statuses", () => {
      expect(getDentistQuickActions({ status: "COMPLETED" }, false)).toEqual(
        [],
      );
      expect(getDentistQuickActions({ status: "CANCELLED" }, false)).toEqual(
        [],
      );
      expect(getDentistQuickActions({ status: "CANCELED" }, false)).toEqual([]);
    });
  });

  describe("metadata & heading formatters", () => {
    it("maps status chip metadata including CANCELED and unknown", () => {
      expect(getDentistStatusChipMeta("SCHEDULED").label).toBe("Programada");
      expect(getDentistStatusChipMeta("IN_PROGRESS").label).toBe("En curso");
      expect(getDentistStatusChipMeta("COMPLETED").label).toBe("Completada");
      expect(getDentistStatusChipMeta("CANCELED").label).toBe("Cancelada");
      expect(getDentistStatusChipMeta("OTHER").cls).toBe(
        "dentist-chip-neutral",
      );
    });

    it("maps status success messages", () => {
      expect(getDentistStatusSuccessMessage("IN_PROGRESS")).toContain(
        "en curso",
      );
      expect(getDentistStatusSuccessMessage("COMPLETED")).toContain(
        "completado",
      );
      expect(getDentistStatusSuccessMessage("CANCELLED")).toContain(
        "cancelado",
      );
      expect(getDentistStatusSuccessMessage("OTHER")).toBe(
        "Estado del turno actualizado.",
      );
    });

    it("formats clinic today heading anchored in Buenos Aires", () => {
      // 2026-12-28T01:30:00Z is still Sunday 27 Dec 22:30 in Buenos Aires (UTC-3)
      expect(formatClinicTodayHeading(new Date("2026-12-28T01:30:00Z"))).toBe(
        "Domingo 27 de diciembre de 2026",
      );
      expect(formatClinicTodayHeading(new Date("2026-12-28T15:00:00Z"))).toBe(
        "Lunes 28 de diciembre de 2026",
      );
    });
  });

  describe("isTerminalAppointmentStatus", () => {
    it("identifies COMPLETED, CANCELLED, and legacy CANCELED as terminal", () => {
      expect(isTerminalAppointmentStatus("COMPLETED")).toBe(true);
      expect(isTerminalAppointmentStatus("CANCELLED")).toBe(true);
      expect(isTerminalAppointmentStatus("CANCELED")).toBe(true);
      expect(isTerminalAppointmentStatus("SCHEDULED")).toBe(false);
      expect(isTerminalAppointmentStatus("IN_PROGRESS")).toBe(false);
      expect(isTerminalAppointmentStatus(null)).toBe(false);
    });
  });

  describe("sortDentistAgenda", () => {
    it("places IN_PROGRESS first (even from prior days), then today/upcoming ascending, then past descending", () => {
      const todayIso = "2026-12-28";
      const list = [
        { id: 1, date: "2027-01-14", time: "15:00", status: "SCHEDULED" },
        { id: 2, date: "2026-10-03", time: "09:00", status: "COMPLETED" },
        { id: 3, date: "2026-12-29", time: "09:00", status: "SCHEDULED" },
        { id: 4, date: "2026-12-27", time: "09:00", status: "IN_PROGRESS" },
        { id: 5, date: "2026-12-05", time: "10:30", status: "COMPLETED" },
        { id: 6, date: "2026-12-28", time: "11:00", status: "SCHEDULED" },
      ];

      const sorted = sortDentistAgenda(list, todayIso);
      expect(sorted.map((a) => a.id)).toEqual([4, 6, 3, 1, 5, 2]);
    });
  });
});
