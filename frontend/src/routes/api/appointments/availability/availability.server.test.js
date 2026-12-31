import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "./+server.js";
import * as api from "#lib/api.js";
import { BACKEND_UNAVAILABLE_MESSAGE } from "#lib/sessionGuard.js";

vi.mock("#lib/api.js", async (importOriginal) => {
  const actual = /** @type {typeof import('#lib/api.js')} */ (
    await importOriginal()
  );
  return {
    ...actual,
    apiFetch: vi.fn(),
    getAuthHeaders: vi.fn((token) => ({ Authorization: `Bearer ${token}` })),
  };
});

/**
 * @param {object} [opts]
 * @param {Record<string, any>} [opts.locals]
 * @param {string} [opts.url]
 */
function makeEvent({
  locals = { user: { id: 10, role: "PATIENT" }, authToken: "jwt-123" },
  url = "http://localhost/api/appointments/availability?dentistId=5&date=2026-12-28&treatmentId=3",
} = {}) {
  return /** @type {any} */ ({
    locals,
    url: new URL(url),
  });
}

describe("GET /api/appointments/availability", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 200 with string slots array and private no-store header", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue(["09:00", "09:30", "17:30"]);

    const res = await GET(makeEvent());
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual(["09:00", "09:30", "17:30"]);
    expect(api.apiFetch).toHaveBeenCalledWith(
      "/api/appointments/availability?dentistId=5&date=2026-12-28&treatmentId=3",
      {
        headers: { Authorization: "Bearer jwt-123" },
      },
    );
  });

  it("returns 503 when locals.backendUnavailable is true", async () => {
    const res = await GET(
      makeEvent({
        locals: { backendUnavailable: true, user: null, authToken: null },
      }),
    );
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ message: BACKEND_UNAVAILABLE_MESSAGE });
    expect(api.apiFetch).not.toHaveBeenCalled();
  });

  it("returns 401 when user or authToken is missing", async () => {
    const resNoUser = await GET(
      makeEvent({ locals: { user: null, authToken: null } }),
    );
    expect(resNoUser.status).toBe(401);
    expect(resNoUser.headers.get("cache-control")).toBe("private, no-store");
    expect(await resNoUser.json()).toEqual({
      message: "Tu sesión venció. Volvé a ingresar.",
    });

    const resNoToken = await GET(
      makeEvent({ locals: { user: { id: 1, role: "PATIENT" } } }),
    );
    expect(resNoToken.status).toBe(401);
    expect(api.apiFetch).not.toHaveBeenCalled();
  });

  it("returns 403 with Cache-Control: private, no-store when PATIENT has mustChangePassword=true", async () => {
    const res = await GET(
      makeEvent({
        locals: {
          user: { id: 3, role: "PATIENT", mustChangePassword: true },
          authToken: "jwt-temp",
        },
      }),
    );

    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(api.apiFetch).not.toHaveBeenCalled();
  });

  it("returns 403 when user role is not ADMIN, DENTIST, or PATIENT", async () => {
    const res = await GET(
      makeEvent({
        locals: { user: { id: 1, role: "GUEST" }, authToken: "jwt-guest" },
      }),
    );
    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      message: "No tenés permisos para consultar disponibilidad.",
    });
    expect(api.apiFetch).not.toHaveBeenCalled();
  });

  it("allows ADMIN and DENTIST and forwards optional valid patientId", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue(["08:00", "08:30"]);

    const adminRes = await GET(
      makeEvent({
        locals: { user: { id: 1, role: "ADMIN" }, authToken: "jwt-admin" },
        url: "http://localhost/api/appointments/availability?dentistId=5&date=2026-12-28&treatmentId=3&patientId=9",
      }),
    );
    expect(adminRes.status).toBe(200);
    expect(api.apiFetch).toHaveBeenCalledWith(
      "/api/appointments/availability?dentistId=5&date=2026-12-28&treatmentId=3&patientId=9",
      { headers: { Authorization: "Bearer jwt-admin" } },
    );

    const dentistRes = await GET(
      makeEvent({
        locals: { user: { id: 5, role: "DENTIST" }, authToken: "jwt-dentist" },
        url: "http://localhost/api/appointments/availability?dentistId=5&date=2026-12-28&treatmentId=3",
      }),
    );
    expect(dentistRes.status).toBe(200);
    expect(api.apiFetch).toHaveBeenCalledWith(
      "/api/appointments/availability?dentistId=5&date=2026-12-28&treatmentId=3",
      { headers: { Authorization: "Bearer jwt-dentist" } },
    );
  });

  it("ignores patientId query param when caller is PATIENT and rejects invalid patientId for staff", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue(["09:00"]);

    const patientRes = await GET(
      makeEvent({
        locals: { user: { id: 10, role: "PATIENT" }, authToken: "jwt-patient" },
        url: "http://localhost/api/appointments/availability?dentistId=5&date=2026-12-28&treatmentId=3&patientId=99",
      }),
    );
    expect(patientRes.status).toBe(200);
    expect(api.apiFetch).toHaveBeenCalledWith(
      "/api/appointments/availability?dentistId=5&date=2026-12-28&treatmentId=3",
      { headers: { Authorization: "Bearer jwt-patient" } },
    );

    const badStaffRes = await GET(
      makeEvent({
        locals: { user: { id: 1, role: "ADMIN" }, authToken: "jwt-admin" },
        url: "http://localhost/api/appointments/availability?dentistId=5&date=2026-12-28&treatmentId=3&patientId=abc",
      }),
    );
    expect(badStaffRes.status).toBe(400);
  });

  it.each([
    "http://localhost/api/appointments/availability?date=2026-12-28",
    "http://localhost/api/appointments/availability?dentistId=abc&date=2026-12-28",
    "http://localhost/api/appointments/availability?dentistId=0&date=2026-12-28",
    "http://localhost/api/appointments/availability?dentistId=-1&date=2026-12-28",
    "http://localhost/api/appointments/availability?dentistId=%2B5&date=2026-12-28",
    "http://localhost/api/appointments/availability?dentistId=9007199254740992&date=2026-12-28",
    "http://localhost/api/appointments/availability?dentistId=5",
    "http://localhost/api/appointments/availability?dentistId=5&date=%2B2026-12-28",
    "http://localhost/api/appointments/availability?dentistId=5&date=2026-02-29",
    "http://localhost/api/appointments/availability?dentistId=5&date=2026-02-31",
    "http://localhost/api/appointments/availability?dentistId=5&date=not-a-date",
  ])("returns 400 for missing or invalid query params (%s)", async (url) => {
    const res = await GET(makeEvent({ url }));
    expect(res.status).toBe(400);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      message: "Seleccioná un odontólogo y una fecha válida.",
    });
    expect(api.apiFetch).not.toHaveBeenCalled();
  });

  it("returns 503 when backend returns malformed non-string-array payload", async () => {
    vi.mocked(api.apiFetch).mockResolvedValueOnce({ slots: ["09:00"] });
    const resObj = await GET(makeEvent());
    expect(resObj.status).toBe(503);
    expect(resObj.headers.get("cache-control")).toBe("private, no-store");

    vi.mocked(api.apiFetch).mockResolvedValueOnce(["09:00", 123]);
    const resMixed = await GET(makeEvent());
    expect(resMixed.status).toBe(503);
    expect(resMixed.headers.get("cache-control")).toBe("private, no-store");
  });

  it("returns 503 with safe message on uncertain backend error", async () => {
    vi.mocked(api.apiFetch).mockRejectedValueOnce(
      Object.assign(new TypeError("fetch failed"), { kind: "network" }),
    );
    const res = await GET(makeEvent());
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      message: "No pudimos consultar los horarios libres en este momento.",
    });
  });

  it.each([400, 401, 403, 404, 409])(
    "preserves HTTP status %i and useful backend message",
    async (status) => {
      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("Odontólogo no encontrado"), {
          status,
          kind: "http",
        }),
      );
      const res = await GET(makeEvent());
      expect(res.status).toBe(status);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(await res.json()).toEqual({
        message: "Odontólogo no encontrado",
      });
    },
  );

  it("uses safe fallback message when backend 4xx error message is not useful and maps unexpected status to 503", async () => {
    vi.mocked(api.apiFetch).mockRejectedValueOnce(
      Object.assign(new Error("HTTP error! status: 404"), {
        status: 404,
        kind: "http",
      }),
    );
    const res404 = await GET(makeEvent());
    expect(res404.status).toBe(404);
    expect(await res404.json()).toEqual({
      message: "No pudimos consultar los horarios libres.",
    });

    vi.mocked(api.apiFetch).mockRejectedValueOnce(
      Object.assign(new Error("Teapot"), { status: 418, kind: "http" }),
    );
    const res418 = await GET(makeEvent());
    expect(res418.status).toBe(503);
    expect(res418.headers.get("cache-control")).toBe("private, no-store");
  });

  it.each([
    [
      "DENTIST",
      "appointmentId=7&treatmentId=3&durationMinutes=90",
      "appointmentId=7&treatmentId=3&durationMinutes=90",
    ],
    ["ADMIN", "appointmentId=7", "appointmentId=7"],
    ["PATIENT", "appointmentId=7&treatmentId=3", "treatmentId=3"],
  ])("forwards what %s may ask for (%s)", async (role, sent, forwarded) => {
    vi.mocked(api.apiFetch).mockResolvedValue([]);
    const res = await GET(
      makeEvent({
        locals: { user: { id: 1, role }, authToken: "t" },
        url: `http://localhost/api/appointments/availability?dentistId=5&date=2026-12-28&${sent}`,
      }),
    );
    expect(res.status).toBe(200);
    expect(api.apiFetch).toHaveBeenCalledWith(
      `/api/appointments/availability?dentistId=5&date=2026-12-28&${forwarded}`,
      { headers: { Authorization: "Bearer t" } },
    );
  });

  it.each([
    "",
    "&treatmentId=abc",
    "&treatmentId=3&durationMinutes=x",
    "&appointmentId=0",
  ])("rejects an incomplete or invalid choice (%j)", async (query) => {
    const res = await GET(
      makeEvent({
        locals: { user: { id: 1, role: "ADMIN" }, authToken: "t" },
        url: `http://localhost/api/appointments/availability?dentistId=5&date=2026-12-28${query}`,
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      message: "Elegí una prestación para ver los horarios.",
    });
    expect(api.apiFetch).not.toHaveBeenCalled();
  });
});
