import { describe, it, expect } from "vitest";
import {
  appointmentRange,
  appointmentTreatment,
  availabilityUrl,
  durationFor,
  formatTimeRange,
  groupBySpecialty,
  latestStart,
} from "./booking.js";

describe("booking helpers", () => {
  it.each([
    ["10:00", 45, "10:00–10:45"],
    ["16:30", 90, "16:30–18:00"],
    ["09:45", 30, "09:45–10:15"],
  ])("formats %s for %i minutes", (start, minutes, range) => {
    expect(formatTimeRange(start, minutes)).toBe(range);
  });

  it.each([
    [30, "17:30"],
    [45, "17:15"],
    [90, "16:30"],
  ])("ends the day with a %i minute start at %s", (minutes, start) => {
    expect(latestStart(minutes)).toBe(start);
  });

  it("groups treatments by specialty, sorted", () => {
    const groups = groupBySpecialty([
      { id: 1, specialty: { id: 2, name: "Ortodoncia" } },
      { id: 2, specialty: { id: 1, name: "Clínica" } },
      { id: 3, specialty: { id: 2, name: "Ortodoncia" } },
    ]);
    expect(groups.map((g) => [g.name, g.items.map((t) => t.id)])).toEqual([
      ["Clínica", [2]],
      ["Ortodoncia", [1, 3]],
    ]);
  });

  it.each([
    [[45], "", 45],
    [[60, 90], "", null],
    [[60, 90], "90", 90],
    [[60, 90], "30", null],
  ])("resolves the duration of %j with %j", (durations, chosen, expected) => {
    expect(durationFor({ durations }, chosen)).toBe(expected);
  });

  it("builds the availability URL with only what is set", () => {
    expect(
      availabilityUrl({
        dentistId: "2",
        date: "2030-07-08",
        treatmentId: "5",
        durationMinutes: 90,
        patientId: "",
      }),
    ).toBe(
      "/api/appointments/availability?dentistId=2&date=2030-07-08&treatmentId=5&durationMinutes=90",
    );
  });
});

describe("appointment labels", () => {
  it("use the stored treatment and duration", () => {
    const appointment = {
      time: "10:00",
      durationMinutes: 45,
      treatmentName: "Limpieza",
    };
    expect(appointmentRange(appointment)).toBe("10:00–10:45");
    expect(appointmentTreatment(appointment)).toBe("Limpieza");
  });

  it("say what an old appointment lacks and give it half an hour", () => {
    expect(appointmentRange({ time: "09:30" })).toBe("09:30–10:00");
    expect(appointmentTreatment({ treatmentName: null })).toBe(
      "Sin prestación registrada",
    );
  });

  it("has no range without a start", () => {
    expect(appointmentRange({})).toBe("");
  });
});
