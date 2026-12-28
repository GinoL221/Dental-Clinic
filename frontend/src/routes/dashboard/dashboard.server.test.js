import { describe, it, expect, vi, beforeEach } from "vitest";
import { load, actions } from "./+page.server.js";
import * as api from "../../lib/api.js";
import { createMockEvent } from "../../test/mockFactory.js";

vi.mock("../../lib/api.js", async (importOriginal) => {
  const actual = /** @type {typeof import('../../lib/api.js')} */ (
    await importOriginal()
  );
  return {
    ...actual,
    apiFetch: vi.fn(),
    getAuthHeaders: vi.fn((token) => ({ Authorization: `Bearer ${token}` })),
  };
});

describe("Dashboard Route Server Loader", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("should allow access if user is ADMIN", async () => {
    const mockSnapshot = {
      totalAppointments: 10,
      totalDentists: 5,
      totalPatients: 20,
      todayAppointments: 2,
      monthlyStats: [],
      upcomingAppointments: [],
    };
    const mockDentists = [{ id: 1, firstName: "Ana", lastName: "Gómez" }];
    vi.mocked(api.apiFetch).mockImplementation(
      (/** @type {string} */ endpoint) =>
        endpoint.includes("/dentists")
          ? Promise.resolve(mockDentists)
          : Promise.resolve(mockSnapshot),
    );

    const event = createMockEvent({
      locals: {
        user: { id: 1, email: "admin@clinic.com", role: "ADMIN" },
        authToken: "mock-token",
      },
    });
    const result = await load(event);
    expect(result).toEqual({
      user: { id: 1, email: "admin@clinic.com", role: "ADMIN" },
      snapshot: mockSnapshot,
      dentists: mockDentists,
      filters: { from: null, to: null, dentistId: null },
      clinicNowIso: expect.any(String),
    });
    expect(api.getAuthHeaders).toHaveBeenCalledWith("mock-token");
    expect(api.apiFetch).toHaveBeenCalledWith(
      "/api/dashboard/snapshot",
      expect.any(Object),
    );
  });

  it("should throw 403 if user is not ADMIN", async () => {
    const event = createMockEvent({
      locals: {
        user: { id: 2, email: "patient@email.com", role: "PATIENT" },
        authToken: "mock-token",
      },
    });
    await expect(load(event)).rejects.toMatchObject({
      status: 403,
    });
  });

  it("should redirect to /login if user is not logged in", async () => {
    const event = createMockEvent({
      locals: {},
    });
    await expect(load(event)).rejects.toMatchObject({
      status: 303,
      location: "/login",
    });
  });

  it("should redirect to /login if authToken is missing even when user is present", async () => {
    const event = createMockEvent({
      locals: {
        user: { id: 1, email: "admin@clinic.com", role: "ADMIN" },
        authToken: null,
      },
    });
    await expect(load(event)).rejects.toMatchObject({
      status: 303,
      location: "/login",
    });
  });

  it("should forward valid from/to/dentistId params to the snapshot fetch", async () => {
    const mockSnapshot = {
      totalAppointments: 3,
      totalDentists: 5,
      totalPatients: 20,
      todayAppointments: 0,
      monthlyStats: [],
      upcomingAppointments: [],
    };
    const mockDentists = [{ id: 7, firstName: "Ana", lastName: "Gómez" }];
    vi.mocked(api.apiFetch).mockImplementation(
      (/** @type {string} */ endpoint) =>
        endpoint.includes("/dentists")
          ? Promise.resolve(mockDentists)
          : Promise.resolve(mockSnapshot),
    );

    const event = createMockEvent({
      url: new URL(
        "http://localhost/dashboard?from=2026-01-01&to=2026-06-01&dentistId=7",
      ),
      locals: {
        user: { id: 1, email: "admin@clinic.com", role: "ADMIN" },
        authToken: "mock-token",
      },
    });
    const result = await load(event);

    expect(api.apiFetch).toHaveBeenCalledWith(
      "/api/dashboard/snapshot?from=2026-01-01&to=2026-06-01&dentistId=7",
      expect.any(Object),
    );
    expect(result).toEqual({
      user: { id: 1, email: "admin@clinic.com", role: "ADMIN" },
      snapshot: mockSnapshot,
      dentists: mockDentists,
      filters: { from: "2026-01-01", to: "2026-06-01", dentistId: 7 },
      clinicNowIso: expect.any(String),
    });
  });

  it("should fall back to an unfiltered fetch and echo raw values plus filterError when the range is inverted", async () => {
    const mockSnapshot = {
      totalAppointments: 10,
      totalDentists: 5,
      totalPatients: 20,
      todayAppointments: 2,
      monthlyStats: [],
      upcomingAppointments: [],
    };
    vi.mocked(api.apiFetch).mockImplementation(
      (/** @type {string} */ endpoint) =>
        endpoint.includes("/dentists")
          ? Promise.resolve([])
          : Promise.resolve(mockSnapshot),
    );

    const event = createMockEvent({
      url: new URL("http://localhost/dashboard?from=2026-06-01&to=2026-01-01"),
      locals: {
        user: { id: 1, email: "admin@clinic.com", role: "ADMIN" },
        authToken: "mock-token",
      },
    });
    const result = await load(event);

    expect(api.apiFetch).toHaveBeenCalledWith(
      "/api/dashboard/snapshot",
      expect.any(Object),
    );
    expect(result).toEqual({
      user: { id: 1, email: "admin@clinic.com", role: "ADMIN" },
      snapshot: mockSnapshot,
      dentists: [],
      filters: { from: "2026-06-01", to: "2026-01-01", dentistId: "" },
      clinicNowIso: expect.any(String),
      filterError: 'La fecha "desde" no puede ser posterior a la fecha "hasta"',
    });
  });

  it("should fall back to an unfiltered fetch and echo a filterError for a non-numeric dentistId", async () => {
    const mockSnapshot = {
      totalAppointments: 10,
      totalDentists: 5,
      totalPatients: 20,
      todayAppointments: 2,
      monthlyStats: [],
      upcomingAppointments: [],
    };
    vi.mocked(api.apiFetch).mockImplementation(
      (/** @type {string} */ endpoint) =>
        endpoint.includes("/dentists")
          ? Promise.resolve([])
          : Promise.resolve(mockSnapshot),
    );

    const event = createMockEvent({
      url: new URL("http://localhost/dashboard?dentistId=abc"),
      locals: {
        user: { id: 1, email: "admin@clinic.com", role: "ADMIN" },
        authToken: "mock-token",
      },
    });
    const result = await load(event);

    expect(api.apiFetch).toHaveBeenCalledWith(
      "/api/dashboard/snapshot",
      expect.any(Object),
    );
    expect(result).toEqual({
      user: { id: 1, email: "admin@clinic.com", role: "ADMIN" },
      snapshot: mockSnapshot,
      dentists: [],
      filters: { from: "", to: "", dentistId: "abc" },
      clinicNowIso: expect.any(String),
      filterError: "El odontólogo seleccionado no es válido",
    });
  });

  it("surfaces partialWarning when auxiliary dentists list fails to load", async () => {
    const mockSnapshot = {
      totalAppointments: 1,
      totalDentists: 1,
      totalPatients: 1,
      todayAppointments: 0,
      monthlyStats: [],
      upcomingAppointments: [],
      statusBreakdown: [],
      dentistBreakdown: [],
    };

    vi.mocked(api.apiFetch).mockImplementation(
      (/** @type {string} */ endpoint) =>
        endpoint.includes("/dentists")
          ? Promise.reject(
              Object.assign(new Error("HTTP error! status: 503"), {
                status: 503,
              }),
            )
          : Promise.resolve(mockSnapshot),
    );

    const event = createMockEvent({
      url: new URL("http://localhost/dashboard"),
      locals: {
        user: { id: 1, email: "admin@clinic.com", role: "ADMIN" },
        authToken: "mock-token",
      },
    });
    const result = /** @type {any} */ (await load(event));
    expect(result.partialWarning).toContain("odontólogos");
  });

  describe("actions.updateStatus", () => {
    it("returns fail(503) with uncertain-outcome message on 503 instead of leaking raw HTTP status text", async () => {
      const formData = new URLSearchParams();
      formData.append("id", "7");
      formData.append("status", "CANCELLED");

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("HTTP error! status: 503"), {
          status: 503,
          kind: "http",
        }),
      );

      const event = createMockEvent({
        request: { formData: vi.fn().mockResolvedValue(formData) },
        locals: {
          user: { id: 1, role: "ADMIN" },
          authToken: "mock-token",
        },
      });

      const result = await actions.updateStatus(event);
      expect(result).toMatchObject({
        status: 503,
        data: {
          statusSuccess: false,
          statusConflict: false,
        },
      });
    });

    it("returns fail(409) with statusConflict=true on backend conflict", async () => {
      const formData = new URLSearchParams({ id: "7", status: "IN_PROGRESS" });
      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("El odontólogo ya tiene un turno en curso"), {
          status: 409,
        }),
      );

      const event = createMockEvent({
        request: { formData: vi.fn().mockResolvedValue(formData) },
        locals: { user: { id: 1, role: "ADMIN" }, authToken: "mock-token" },
      });

      const result = await actions.updateStatus(event);
      expect(result).toMatchObject({
        status: 409,
        data: {
          statusSuccess: false,
          statusError: "El odontólogo ya tiene un turno en curso",
          statusConflict: true,
        },
      });
    });

    it("returns fail(400) for invalid status and success object on valid transition", async () => {
      const badEvent = createMockEvent({
        request: {
          formData: vi
            .fn()
            .mockResolvedValue(
              new URLSearchParams({ id: "7", status: "NOPE" }),
            ),
        },
        locals: { user: { id: 1, role: "ADMIN" }, authToken: "mock-token" },
      });
      expect(await actions.updateStatus(badEvent)).toMatchObject({
        status: 400,
        data: { statusSuccess: false },
      });

      vi.mocked(api.apiFetch).mockResolvedValueOnce({
        id: 7,
        status: "COMPLETED",
      });
      const okEvent = createMockEvent({
        request: {
          formData: vi
            .fn()
            .mockResolvedValue(
              new URLSearchParams({ id: "7", status: "COMPLETED" }),
            ),
        },
        locals: { user: { id: 1, role: "ADMIN" }, authToken: "mock-token" },
      });
      expect(await actions.updateStatus(okEvent)).toEqual({
        statusSuccess: true,
        updatedId: "7",
        updatedStatus: "COMPLETED",
      });
    });
  });
});
