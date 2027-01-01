import { describe, it, expect } from "vitest";
import {
  CLINIC_TIME_ZONE,
  CLINIC_LAST_START,
  getClinicNowParts,
  getClinicTodayIso,
  parseIsoDateParts,
  isValidIsoDate,
  getIsoDayOfWeek,
  addClinicDays,
  isClinicWeekend,
  timeToMinutes,
  isFutureClinicAppointment,
  isUpcomingPatientAppointment,
  patientCancelDeadline,
  compareAppointmentsAsc,
  compareAppointmentsDesc,
  getUpcomingClinicWeekdays,
  formatClinicDateLong,
  formatClinicDateFull,
  getClinicDateDisplayParts,
  nextClinicWeekdayAfter,
  formatDentistDisplayName,
  formatDentistSpecialties,
} from "./clinicClock.js";

describe("patient cancellation cutoff", () => {
  const appointment = {
    status: "SCHEDULED",
    date: "2030-07-08",
    time: "10:00",
  };

  it.each([
    ["exactly one hour", appointment, "2030-07-08T12:00:00.000Z", true],
    ["one millisecond late", appointment, "2030-07-08T12:00:00.001Z", false],
    ["already started", appointment, "2030-07-08T13:00:00.000Z", false],
    [
      "across midnight",
      { ...appointment, date: "2030-07-09", time: "00:30" },
      "2030-07-09T02:30:00.000Z",
      true,
    ],
    [
      "not scheduled",
      { ...appointment, status: "COMPLETED" },
      "2030-07-08T12:00:00.000Z",
      false,
    ],
    [
      "invalid date",
      { ...appointment, date: "2030-02-30" },
      "2030-07-08T12:00:00.000Z",
      false,
    ],
    [
      "invalid time",
      { ...appointment, time: "24:00" },
      "2030-07-08T12:00:00.000Z",
      false,
    ],
    ["invalid now", appointment, "invalid", false],
  ])("%s", (_label, appt, now, expected) => {
    expect(new Date(now).getTime() <= patientCancelDeadline(appt)).toBe(
      expected,
    );
  });
});

describe("clinicClock", () => {
  it("exports Buenos Aires clinic schedule constants", () => {
    expect(CLINIC_TIME_ZONE).toBe("America/Argentina/Buenos_Aires");
    expect(CLINIC_LAST_START).toBe("17:30");
  });

  it("converts UTC instants across day rollover into Buenos Aires local time", () => {
    // 2026-12-29T01:30:00Z is 2026-12-28 22:30 in Buenos Aires (UTC-3)
    const instant = new Date("2026-12-29T01:30:00Z");
    const parts = getClinicNowParts(instant);
    expect(parts).toEqual({
      year: 2026,
      month: 12,
      day: 28,
      hour: 22,
      minute: 30,
      isoDate: "2026-12-28",
      minutesOfDay: 22 * 60 + 30,
    });
    expect(getClinicTodayIso(instant)).toBe("2026-12-28");
  });

  it("normalizes midnight hour cleanly (00:xx, never 24:xx)", () => {
    // 2026-12-29T03:05:00Z is 2026-12-29 00:05 in Buenos Aires
    const parts = getClinicNowParts(new Date("2026-12-29T03:05:00Z"));
    expect(parts.isoDate).toBe("2026-12-29");
    expect(parts.hour).toBe(0);
    expect(parts.minute).toBe(5);
    expect(parts.minutesOfDay).toBe(5);
  });

  it("parses and validates ISO calendar dates including leap years", () => {
    expect(parseIsoDateParts("2024-02-29")).toEqual({
      year: 2024,
      month: 2,
      day: 29,
    });
    expect(isValidIsoDate("2024-02-29")).toBe(true);
    expect(isValidIsoDate("2026-02-29")).toBe(false);
    expect(isValidIsoDate("2026-02-31")).toBe(false);
    expect(isValidIsoDate("2026-13-01")).toBe(false);
    expect(isValidIsoDate("2026-1-5")).toBe(false);
    expect(isValidIsoDate("invalid")).toBe(false);
    expect(isValidIsoDate("")).toBe(false);
    expect(isValidIsoDate(null)).toBe(false);
  });

  it("computes weekday and calendar arithmetic immune to host timezone", () => {
    // 2026-12-28 is Monday (1), 2027-01-02 is Saturday (6), 2027-01-03 is Sunday (0)
    expect(getIsoDayOfWeek("2026-12-28")).toBe(1);
    expect(getIsoDayOfWeek("2027-01-02")).toBe(6);
    expect(getIsoDayOfWeek("2027-01-03")).toBe(0);
    expect(getIsoDayOfWeek("bad")).toBe(-1);

    expect(isClinicWeekend("2026-12-28")).toBe(false);
    expect(isClinicWeekend("2027-01-02")).toBe(true);
    expect(isClinicWeekend("2027-01-03")).toBe(true);
    expect(isClinicWeekend("bad")).toBe(false);

    expect(addClinicDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addClinicDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addClinicDays("2026-12-28", -2)).toBe("2026-12-26");
    expect(addClinicDays("bad", 1)).toBe("");
    expect(addClinicDays("2026-12-28", Number.NaN)).toBe("");
  });

  it("parses HH:mm strictly with range validation", () => {
    expect(timeToMinutes("00:00")).toBe(0);
    expect(timeToMinutes("08:00")).toBe(480);
    expect(timeToMinutes("17:30")).toBe(1050);
    expect(timeToMinutes("23:59")).toBe(1439);

    expect(Number.isNaN(timeToMinutes("24:00"))).toBe(true);
    expect(Number.isNaN(timeToMinutes("12:60"))).toBe(true);
    expect(Number.isNaN(timeToMinutes("8:00"))).toBe(true);
    expect(Number.isNaN(timeToMinutes("08:00:00"))).toBe(true);
    expect(Number.isNaN(timeToMinutes(""))).toBe(true);
    expect(Number.isNaN(timeToMinutes(null))).toBe(true);
  });

  it("checks future clinic appointments with strict > against Buenos Aires time", () => {
    // 2026-12-28T20:29:00Z == 2026-12-28 17:29 BA
    const beforeCutoff = new Date("2026-12-28T20:29:00Z");
    expect(isFutureClinicAppointment("2026-12-28", "17:30", beforeCutoff)).toBe(
      true,
    );
    expect(isFutureClinicAppointment("2026-12-28", "17:29", beforeCutoff)).toBe(
      false,
    );

    // 2026-12-28T20:30:00Z == 2026-12-28 17:30 BA
    const atCutoff = new Date("2026-12-28T20:30:00Z");
    expect(isFutureClinicAppointment("2026-12-28", "17:30", atCutoff)).toBe(
      false,
    );
    expect(isFutureClinicAppointment("2026-12-29", "08:00", atCutoff)).toBe(
      true,
    );
    expect(isFutureClinicAppointment("2026-12-27", "17:30", atCutoff)).toBe(
      false,
    );
    expect(isFutureClinicAppointment("invalid", "10:00", atCutoff)).toBe(false);
    expect(isFutureClinicAppointment("2026-12-29", "bad", atCutoff)).toBe(
      false,
    );
  });

  it("filters upcoming patient appointments by SCHEDULED status and future time", () => {
    const now = new Date("2026-12-28T15:00:00Z"); // 12:00 BA
    expect(
      isUpcomingPatientAppointment(
        { status: "SCHEDULED", date: "2026-12-28", time: "12:30" },
        now,
      ),
    ).toBe(true);
    expect(
      isUpcomingPatientAppointment(
        { status: "CANCELLED", date: "2026-12-29", time: "10:00" },
        now,
      ),
    ).toBe(false);
    expect(
      isUpcomingPatientAppointment(
        { status: "SCHEDULED", date: "2026-12-28", time: "12:00" },
        now,
      ),
    ).toBe(false);
    expect(isUpcomingPatientAppointment(null, now)).toBe(false);
  });

  it("sorts appointments deterministically ascending and descending with id tiebreak", () => {
    const list = [
      { id: 3, date: "2026-12-29", time: "09:00" },
      { id: 2, date: "2026-12-28", time: "10:00" },
      { id: 1, date: "2026-12-28", time: "10:00" },
      { id: 4, date: "2026-12-28", time: "08:30" },
    ];
    expect([...list].sort(compareAppointmentsAsc).map((a) => a.id)).toEqual([
      4, 1, 2, 3,
    ]);
    expect([...list].sort(compareAppointmentsDesc).map((a) => a.id)).toEqual([
      3, 2, 1, 4,
    ]);
    expect(
      compareAppointmentsAsc(
        { id: "a", date: "2026-12-28", time: "08:00" },
        { id: "b", date: "2026-12-28", time: "08:00" },
      ),
    ).toBe(-1);
    expect(
      compareAppointmentsAsc(
        { id: 1, date: "2026-12-28", time: "08:00" },
        { id: 1, date: "2026-12-28", time: "08:00" },
      ),
    ).toBe(0);
  });

  it("computes upcoming clinic weekdays honoring the 17:30 BA cutoff and skipping weekends", () => {
    // 2026-12-28T20:29:00Z == Mon 2026-12-28 17:29 BA -> includes Mon 28
    const before = getUpcomingClinicWeekdays(
      new Date("2026-12-28T20:29:00Z"),
      3,
    );
    expect(before.map((d) => d.value)).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
    ]);
    expect(before[0]).toEqual({
      value: "2026-12-28",
      label: "Lun 28",
      shortWeekday: "Lun",
      dayNumber: 28,
      shortMonth: "dic",
      longLabel: "lunes 28 de diciembre",
    });

    // 2026-12-28T20:30:00Z == Mon 2026-12-28 17:30 BA -> advances to Tue 29
    const atCutoff = getUpcomingClinicWeekdays(
      new Date("2026-12-28T20:30:00Z"),
      2,
    );
    expect(atCutoff.map((d) => d.value)).toEqual(["2026-12-29", "2026-12-30"]);

    // Default count = 8, starting Friday 2026-12-25 18:00 BA (21:00Z) skips Sat/Sun
    const fromFridayEvening = getUpcomingClinicWeekdays(
      new Date("2026-12-25T21:00:00Z"),
    );
    expect(fromFridayEvening).toHaveLength(8);
    expect(fromFridayEvening[0].value).toBe("2026-12-28");
  });

  it("formats long/full Spanish dates, display parts, and next weekday", () => {
    expect(formatClinicDateLong("2026-12-28")).toBe("lunes 28 de diciembre");
    expect(formatClinicDateLong("invalid")).toBe("invalid");

    expect(formatClinicDateFull("2026-12-28")).toBe("28 de diciembre de 2026");
    expect(formatClinicDateFull("invalid")).toBe("invalid");

    expect(getClinicDateDisplayParts("2026-12-28")).toEqual({
      dayNumber: 28,
      weekdayLong: "Lunes",
      monthLong: "diciembre",
      year: 2026,
    });
    expect(getClinicDateDisplayParts("bad")).toBeNull();

    expect(nextClinicWeekdayAfter("2026-12-25")).toBe("2026-12-28");
    expect(nextClinicWeekdayAfter("2026-12-28")).toBe("2026-12-29");
    expect(nextClinicWeekdayAfter("2027-01-02")).toBe("2027-01-04");
    expect(nextClinicWeekdayAfter("bad")).toBe("");
  });

  it("formats dentist display names and specialties without inventing fake data", () => {
    expect(
      formatDentistDisplayName({
        id: 7,
        firstName: "Laura",
        lastName: "Gómez",
      }),
    ).toBe("Dr/a. Laura Gómez");
    expect(formatDentistDisplayName({ id: 7, firstName: "Laura" })).toBe(
      "Dr/a. Laura",
    );
    expect(formatDentistDisplayName({ id: 7 })).toBe("Odontólogo #7");
    expect(formatDentistDisplayName(null)).toBe("Odontólogo");

    expect(
      formatDentistSpecialties({
        specialties: [
          { name: "Ortodoncia" },
          { name: " " },
          null,
          { name: "Implantología" },
        ],
      }),
    ).toBe("Ortodoncia, Implantología");
    expect(formatDentistSpecialties({ specialties: [] })).toBe("");
    expect(formatDentistSpecialties({})).toBe("");
    expect(formatDentistSpecialties(null)).toBe("");
  });
});
