import { describe, it, expect } from "vitest";
import {
  toIsoDate,
  parseIsoDate,
  getUpcomingWeekdays,
  getTimeSlotsForDate,
  validateBookingDate,
  formatBookingDateLong,
} from "./landingBooking.js";

describe("landingBooking helpers", () => {
  it("formats and parses valid ISO dates anchored to Buenos Aires without timezone drift", () => {
    const d = parseIsoDate("2026-12-28");
    expect(d).not.toBeNull();
    expect(d && toIsoDate(d)).toBe("2026-12-28");
    expect(parseIsoDate("2026-02-31")).toBeNull();
    expect(parseIsoDate("invalid")).toBeNull();

    // 2026-12-29T01:30:00Z is still 2026-12-28 22:30 in Buenos Aires (UTC-3)
    expect(toIsoDate(new Date("2026-12-29T01:30:00Z"))).toBe("2026-12-28");
  });

  it("skips weekends when computing upcoming clinic weekdays", () => {
    // Friday Dec 25, 2026 at 10:00-03:00 -> Fri 25, Mon 28, Tue 29, Wed 30
    const fridayMorning = new Date("2026-12-25T10:00:00-03:00");
    const days = getUpcomingWeekdays(fridayMorning, 4);
    expect(days.map((d) => d.value)).toEqual([
      "2026-12-25",
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
    ]);
    expect(days[0].label).toBe("Vie 25");
  });

  it("advances to next weekday when clinic time is at or past 17:30 BA", () => {
    // 2026-12-25T20:29:00Z == Fri 17:29 BA -> Fri 25 still has 17:30 slot
    const beforeCutoff = new Date("2026-12-25T20:29:00Z");
    expect(getUpcomingWeekdays(beforeCutoff, 2).map((d) => d.value)).toEqual([
      "2026-12-25",
      "2026-12-28",
    ]);

    // 2026-12-25T20:30:00Z == Fri 17:30 BA -> advances to Mon 28
    const atCutoff = new Date("2026-12-25T20:30:00Z");
    expect(getUpcomingWeekdays(atCutoff, 2).map((d) => d.value)).toEqual([
      "2026-12-28",
      "2026-12-29",
    ]);
  });

  it("filters out elapsed slots for today and returns full 08:00-17:30 (20 slots) for future days", () => {
    const now = new Date("2026-12-28T16:15:00-03:00");
    expect(getTimeSlotsForDate("2026-12-28", now)).toEqual([
      "16:30",
      "17:00",
      "17:30",
    ]);
    expect(getTimeSlotsForDate("2026-12-28", now)).not.toContain("18:00");

    const future = getTimeSlotsForDate("2026-12-29", now);
    expect(future[0]).toBe("08:00");
    expect(future[future.length - 1]).toBe("17:30");
    expect(future).not.toContain("18:00");
    expect(future.length).toBe(20);

    expect(getTimeSlotsForDate("invalid", now)).toEqual([]);
  });

  it("rejects empty, invalid, past, and weekend dates against Buenos Aires today", () => {
    // 2026-12-29T01:30:00Z == 2026-12-28 22:30 BA
    const now = new Date("2026-12-29T01:30:00Z");
    expect(validateBookingDate("", now)).toContain("lunes a viernes");
    expect(validateBookingDate("2026-02-31", now)).toContain("no es válida");
    expect(validateBookingDate("2026-12-27", now)).toContain("a partir de hoy");
    expect(validateBookingDate("2026-12-28", now)).toBe("");
    expect(validateBookingDate("2027-01-02", now)).toContain(
      "Sábados y domingos",
    );
    expect(validateBookingDate("2026-12-29", now)).toBe("");
  });

  it("formats long Spanish date labels", () => {
    expect(formatBookingDateLong("2026-12-28")).toBe("lunes 28 de diciembre");
  });
});
