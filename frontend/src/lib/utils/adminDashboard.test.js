import { describe, it, expect } from "vitest";
import {
  formatDayMonthShort,
  formatWorkingDayLabel,
  formatUpcomingDayLabel,
  buildDailyLoadItems,
  buildStatusBreakdownItems,
  buildDentistBreakdownItems,
  findActiveConflictForUpcoming,
  describeDashboardFilters,
  sortAdminAppointments,
} from "./adminDashboard.js";

describe("adminDashboard helpers", () => {
  describe("date labels", () => {
    it("formats DD/MM and falls back cleanly on invalid input", () => {
      expect(formatDayMonthShort("2026-12-28")).toBe("28/12");
      expect(formatDayMonthShort("bad")).toBe("bad");
      expect(formatDayMonthShort("")).toBe("");
    });

    it("formats working-day labels with Hoy prefix for today", () => {
      expect(formatWorkingDayLabel("2026-12-28", "2026-12-28")).toBe(
        "Hoy · Lun 28",
      );
      expect(formatWorkingDayLabel("2026-12-29", "2026-12-28")).toBe("Mar 29");
      expect(formatWorkingDayLabel("invalid", "2026-12-28")).toBe("invalid");
    });

    it("formats upcoming row day labels", () => {
      expect(formatUpcomingDayLabel("2026-12-28", "2026-12-28")).toBe("Hoy");
      expect(formatUpcomingDayLabel("2026-12-29", "2026-12-28")).toBe("29/12");
      expect(formatUpcomingDayLabel("", "2026-12-28")).toBe("");
    });
  });

  describe("buildDailyLoadItems", () => {
    it("computes relative bar widths and highlights today in brand blue", () => {
      const items = buildDailyLoadItems(
        [
          { date: "2026-12-28", count: 4 },
          { date: "2026-12-29", count: 2 },
          { date: "2026-12-30", count: 0 },
        ],
        "2026-12-28",
      );

      expect(items).toEqual([
        {
          date: "2026-12-28",
          label: "Hoy · Lun 28",
          count: 4,
          pct: 100,
          barCls: "admin-bar-today",
          isToday: true,
        },
        {
          date: "2026-12-29",
          label: "Mar 29",
          count: 2,
          pct: 50,
          barCls: "admin-bar-day",
          isToday: false,
        },
        {
          date: "2026-12-30",
          label: "Mié 30",
          count: 0,
          pct: 0,
          barCls: "admin-bar-day",
          isToday: false,
        },
      ]);
    });

    it("handles empty or non-array input safely", () => {
      expect(buildDailyLoadItems([], "2026-12-28")).toEqual([]);
      expect(buildDailyLoadItems(null, "2026-12-28")).toEqual([]);
    });
  });

  describe("buildStatusBreakdownItems", () => {
    const labelMap = /** @type {Record<string, string>} */ ({
      SCHEDULED: "Programado",
      IN_PROGRESS: "En curso",
      COMPLETED: "Completado",
      CANCELLED: "Cancelado",
    });

    it("orders all four statuses, normalizes CANCELED, and calculates percentages", () => {
      const items = buildStatusBreakdownItems(
        [
          { status: "COMPLETED", count: 1 },
          { status: "CANCELED", count: 1 },
          { status: "SCHEDULED", count: 2 },
        ],
        (s) => labelMap[s] || s,
      );

      expect(items.map((i) => i.status)).toEqual([
        "SCHEDULED",
        "IN_PROGRESS",
        "COMPLETED",
        "CANCELLED",
      ]);
      expect(items[0]).toMatchObject({
        count: 2,
        pct: 100,
        sharePct: 50,
        valueText: "2 (50%)",
        barCls: "admin-bar-scheduled",
      });
      expect(items[1]).toMatchObject({
        count: 0,
        pct: 0,
        sharePct: 0,
        valueText: "0 (0%)",
        barCls: "admin-bar-progress",
      });
      expect(items[2]).toMatchObject({
        count: 1,
        pct: 50,
        sharePct: 25,
        valueText: "1 (25%)",
        barCls: "admin-bar-done",
      });
      expect(items[3]).toMatchObject({
        count: 1,
        pct: 50,
        sharePct: 25,
        valueText: "1 (25%)",
        barCls: "admin-bar-cancel",
      });
    });

    it("handles zero totals without NaN", () => {
      const items = buildStatusBreakdownItems([], (s) => labelMap[s] || s);
      expect(items).toHaveLength(4);
      items.forEach((item) => {
        expect(item.pct).toBe(0);
        expect(item.sharePct).toBe(0);
        expect(item.valueText).toBe("0 (0%)");
      });
    });
  });

  describe("buildDentistBreakdownItems", () => {
    it("maps widths relative to maximum dentist count and preserves dentistId", () => {
      const items = buildDentistBreakdownItems([
        { dentistId: 7, dentistName: "Ana Gómez", count: 10 },
        { dentistName: "Otros", count: 5 },
      ]);
      expect(items).toEqual([
        {
          dentistId: 7,
          dentistName: "Ana Gómez",
          label: "Ana Gómez",
          count: 10,
          pct: 100,
          barCls: "admin-bar-dentist",
        },
        {
          dentistId: null,
          dentistName: "Otros",
          label: "Otros",
          count: 5,
          pct: 50,
          barCls: "admin-bar-dentist",
        },
      ]);
    });
  });

  describe("findActiveConflictForUpcoming", () => {
    it("prefers backend inProgressByDentist when populated", () => {
      const conflict = findActiveConflictForUpcoming(
        { id: 2, status: "SCHEDULED", dentistId: 7, dentistName: "Ana Gómez" },
        [
          {
            appointmentId: 1,
            dentistId: 7,
            patientName: "Lucía Ruiz",
            date: "2026-12-28",
            time: "09:30",
          },
        ],
        [],
      );
      expect(conflict).toEqual({
        appointmentId: 1,
        dentistId: 7,
        patientName: "Lucía Ruiz",
        date: "2026-12-28",
        time: "09:30",
      });
    });

    it("falls back to upcomingAppointments when inProgressByDentist is empty", () => {
      const conflict = findActiveConflictForUpcoming(
        { id: 2, status: "SCHEDULED", dentistId: 7, dentistName: "Ana Gómez" },
        [],
        [
          {
            id: 1,
            status: "IN_PROGRESS",
            dentistId: 7,
            dentistName: "Ana Gómez",
            patientName: "Lucía Ruiz",
            date: "2026-12-28",
            time: "09:30",
          },
        ],
      );
      expect(conflict?.patientName).toBe("Lucía Ruiz");
    });

    it("returns null for non-SCHEDULED rows or when same dentist has no other active row", () => {
      expect(
        findActiveConflictForUpcoming(
          { id: 1, status: "IN_PROGRESS", dentistId: 7 },
          [
            {
              appointmentId: 1,
              dentistId: 7,
              patientName: "A",
              date: "2026-12-28",
              time: "09:30",
            },
          ],
          [],
        ),
      ).toBeNull();
      expect(
        findActiveConflictForUpcoming(
          { id: 3, status: "SCHEDULED", dentistId: 9 },
          [
            {
              appointmentId: 1,
              dentistId: 7,
              patientName: "A",
              date: "2026-12-28",
              time: "09:30",
            },
          ],
          [],
        ),
      ).toBeNull();
    });
  });

  describe("describeDashboardFilters", () => {
    it("describes dentist and date combinations cleanly", () => {
      const dentists = [{ id: 7, firstName: "Ana", lastName: "Gómez" }];
      expect(
        describeDashboardFilters(
          { dentistId: 7, from: "2026-12-28", to: "2026-12-31" },
          dentists,
        ),
      ).toBe("Dr/a. Ana Gómez · 28/12–31/12");
      expect(
        describeDashboardFilters({ from: "2026-12-28", to: "" }, dentists),
      ).toBe("Desde 28/12/2026");
      expect(
        describeDashboardFilters({ from: "", to: "2026-12-31" }, dentists),
      ).toBe("Hasta 31/12/2026");
      expect(describeDashboardFilters({ dentistId: 99 }, dentists)).toBe(
        "Odontólogo #99",
      );
      expect(describeDashboardFilters(null, dentists)).toBe("");
    });
  });

  describe("sortAdminAppointments", () => {
    it("places today and upcoming ascending before past descending with numeric ID tie-break", () => {
      const sorted = sortAdminAppointments(
        [
          { id: 1, date: "2026-12-20", time: "10:00" },
          { id: 2, date: "2026-12-30", time: "09:00" },
          { id: 10, date: "2026-12-28", time: "11:00" },
          { id: 4, date: "2026-12-25", time: "08:00" },
          { id: 3, date: "2026-12-28", time: "11:00" },
          { id: 5, date: "2026-12-28", time: "09:30" },
        ],
        "2026-12-28",
      );
      expect(sorted.map((a) => a.id)).toEqual([5, 3, 10, 2, 4, 1]);
    });
  });
});
