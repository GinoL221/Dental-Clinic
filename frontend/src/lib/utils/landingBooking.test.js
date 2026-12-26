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
  it("formats and parses valid ISO dates without timezone drift", () => {
    const d = parseIsoDate("2026-12-28");
    expect(d).not.toBeNull();
    expect(d && toIsoDate(d)).toBe("2026-12-28");
    expect(parseIsoDate("2026-02-31")).toBeNull();
    expect(parseIsoDate("invalid")).toBeNull();
  });

  it("skips weekends when computing upcoming clinic weekdays", () => {
    // Friday Dec 25, 2026 at 10:00 -> Fri 25, Mon 28, Tue 29, Wed 30
    const fridayMorning = new Date(2026, 11, 25, 10, 0, 0);
    const days = getUpcomingWeekdays(fridayMorning, 4);
    expect(days.map((d) => d.value)).toEqual([
      "2026-12-25",
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
    ]);
    expect(days[0].label).toBe("Vie 25");
  });

  it("advances to next weekday when current time is past 17:30", () => {
    const fridayEvening = new Date(2026, 11, 25, 18, 0, 0);
    const days = getUpcomingWeekdays(fridayEvening, 2);
    expect(days.map((d) => d.value)).toEqual(["2026-12-28", "2026-12-29"]);
  });

  it("filters out elapsed slots for today and returns full 08:00-18:00 for future days", () => {
    const now = new Date(2026, 11, 28, 16, 15, 0);
    expect(getTimeSlotsForDate("2026-12-28", now)).toEqual([
      "16:30",
      "17:00",
      "17:30",
      "18:00",
    ]);
    const future = getTimeSlotsForDate("2026-12-29", now);
    expect(future[0]).toBe("08:00");
    expect(future[future.length - 1]).toBe("18:00");
    expect(future.length).toBe(21);
  });

  it("rejects empty, past, and weekend dates and accepts future weekdays", () => {
    const now = new Date(2026, 11, 28, 9, 0, 0);
    expect(validateBookingDate("", now)).toContain("lunes a viernes");
    expect(validateBookingDate("2026-12-27", now)).toContain("a partir de hoy");
    expect(validateBookingDate("2027-01-02", now)).toContain(
      "Sábados y domingos",
    );
    expect(validateBookingDate("2026-12-29", now)).toBe("");
  });

  it("formats long Spanish date labels", () => {
    expect(formatBookingDateLong("2026-12-28")).toBe("lunes 28 de diciembre");
  });
});
