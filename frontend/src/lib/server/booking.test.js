import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as api from "../api.js";
import { loadBookableTreatments, readTreatmentChoice } from "./booking.js";

vi.mock("../api.js", async (importOriginal) => ({
  .../** @type {typeof import('../api.js')} */ (await importOriginal()),
  apiFetch: vi.fn(),
}));

const TREATMENT = {
  id: 1,
  name: "Control",
  specialty: { id: 2, name: "Clínica" },
  durations: [30],
  dentists: [],
};
const UNAVAILABLE = {
  treatments: [],
  treatmentsError: "No pudimos cargar las prestaciones.",
};

/** @type {import('vitest').MockInstance} */
let log;
beforeEach(() => {
  vi.resetAllMocks();
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("loadBookableTreatments", () => {
  it("returns a well formed catalogue without logging", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue([TREATMENT]);
    await expect(loadBookableTreatments("t")).resolves.toEqual({
      treatments: [TREATMENT],
      treatmentsError: "",
    });
    expect(log).not.toHaveBeenCalled();
  });

  it.each([
    ["no specialty", { ...TREATMENT, specialty: undefined }],
    ["a specialty without data", { ...TREATMENT, specialty: {} }],
  ])("treats a row with %s as a malformed answer", async (_name, row) => {
    vi.mocked(api.apiFetch).mockResolvedValue([TREATMENT, row]);
    await expect(loadBookableTreatments("t")).resolves.toEqual(UNAVAILABLE);
    expect(log).toHaveBeenCalledWith("Bookable treatments load failed", {
      status: undefined,
      kind: "malformed",
    });
  });

  it("logs the status and kind of a failure, never its message", async () => {
    vi.mocked(api.apiFetch).mockRejectedValue(
      Object.assign(new Error("secret detail"), { status: 500, kind: "http" }),
    );
    await expect(loadBookableTreatments("secret-token")).resolves.toEqual(
      UNAVAILABLE,
    );
    expect(log).toHaveBeenCalledWith("Bookable treatments load failed", {
      status: 500,
      kind: "http",
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret");
  });
});

describe("readTreatmentChoice", () => {
  const read = (/** @type {string} */ query) => {
    const data = new FormData();
    for (const [key, value] of new URLSearchParams(query)) {
      data.append(key, value);
    }
    return readTreatmentChoice(data);
  };

  it("sends numeric ids and durations", () => {
    expect(read("treatmentId=5&durationMinutes=60").body).toEqual({
      treatmentId: 5,
      durationMinutes: 60,
    });
  });

  it.each(["abc", "-30", "1.5", "1e2", "0", ""])(
    "rejects the submitted duration %j with a message",
    (value) => {
      const choice = read(`treatmentId=5&durationMinutes=${value}`);
      expect(choice.error).toBe(
        "La duración elegida no es válida. Elegí una de las opciones.",
      );
      expect(choice.oldData).toEqual({ treatmentId: "5" });
    },
  );

  it("has no error without a submitted duration", () => {
    expect(read("treatmentId=5").error).toBe("");
    expect(read("treatmentId=5").body).toEqual({ treatmentId: 5 });
  });
});
