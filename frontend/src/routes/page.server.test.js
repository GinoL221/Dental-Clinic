import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { load, actions } from "./+page.server.js";
import * as api from "../lib/api.js";
import { createMockEvent } from "../test/mockFactory.js";

vi.mock("../lib/api.js", async (importOriginal) => {
  const actual = /** @type {typeof import('../lib/api.js')} */ (
    await importOriginal()
  );
  return {
    ...actual,
    apiFetch: vi.fn(),
    getAuthHeaders: vi.fn((token) => ({ Authorization: `Bearer ${token}` })),
  };
});

describe("Landing / Home Page Server Loader & Actions", () => {
  const originalDemoEnabled = process.env.APP_DEMO_ENABLED;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.APP_DEMO_ENABLED;
  });

  afterEach(() => {
    if (originalDemoEnabled === undefined) {
      delete process.env.APP_DEMO_ENABLED;
    } else {
      process.env.APP_DEMO_ENABLED = originalDemoEnabled;
    }
  });

  describe("load()", () => {
    it("defaults demoMode to false when APP_DEMO_ENABLED is unset or false", async () => {
      delete process.env.APP_DEMO_ENABLED;
      expect(await load(createMockEvent())).toEqual({ demoMode: false });

      process.env.APP_DEMO_ENABLED = "false";
      expect(await load(createMockEvent())).toEqual({ demoMode: false });

      process.env.APP_DEMO_ENABLED = "TRUE";
      expect(await load(createMockEvent())).toEqual({ demoMode: false });
    });

    it("enables demoMode only when APP_DEMO_ENABLED is strictly 'true'", async () => {
      process.env.APP_DEMO_ENABLED = "true";
      expect(await load(createMockEvent())).toEqual({ demoMode: true });
    });

    it("returns exact demoMode shape for ADMIN, DENTIST without authToken, and PATIENT without authToken", async () => {
      process.env.APP_DEMO_ENABLED = "true";
      expect(
        await load(
          createMockEvent({
            locals: { user: { id: 1, role: "ADMIN" }, authToken: "tok" },
          }),
        ),
      ).toEqual({ demoMode: true });

      expect(
        await load(
          createMockEvent({
            locals: { user: { id: 2, role: "DENTIST" }, authToken: null },
          }),
        ),
      ).toEqual({ demoMode: true });

      expect(
        await load(
          createMockEvent({
            locals: { user: { id: 3, role: "PATIENT" }, authToken: null },
          }),
        ),
      ).toEqual({ demoMode: true });

      expect(api.apiFetch).not.toHaveBeenCalled();
    });

    it("loads appointments and patients for authenticated DENTIST", async () => {
      const mockAppointments = [
        {
          id: 1,
          date: "2026-12-28",
          time: "09:30",
          status: "IN_PROGRESS",
          patientId: 10,
          dentistId: 2,
        },
      ];
      const mockPatients = [
        { id: 10, firstName: "Lucía", lastName: "Pérez", cardIdentity: 1234 },
      ];

      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce(mockAppointments)
        .mockResolvedValueOnce(mockPatients);

      const result = /** @type {Record<string, any>} */ (
        await load(
          createMockEvent({
            locals: {
              user: { id: 2, role: "DENTIST", firstName: "María" },
              authToken: "dentist-tok",
            },
          }),
        )
      );

      expect(result).toMatchObject({
        demoMode: false,
        isDentistHome: true,
        appointments: mockAppointments,
        patients: mockPatients,
      });
      expect(typeof result.clinicNowIso).toBe("string");
      expect(result).not.toHaveProperty("partialWarning");
      expect(result).not.toHaveProperty("loadError");
      expect(api.apiFetch).toHaveBeenCalledWith("/api/appointments", {
        headers: { Authorization: "Bearer dentist-tok" },
      });
      expect(api.apiFetch).toHaveBeenCalledWith("/api/patients", {
        headers: { Authorization: "Bearer dentist-tok" },
      });
    });

    it("guards non-array backend responses and partial/load errors for DENTIST", async () => {
      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce({ unexpected: true })
        .mockResolvedValueOnce(null);

      expect(
        await load(
          createMockEvent({
            locals: {
              user: { id: 2, role: "DENTIST" },
              authToken: "dentist-tok",
            },
          }),
        ),
      ).toMatchObject({
        isDentistHome: true,
        appointments: [],
        patients: [],
      });

      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce([{ id: 1, status: "SCHEDULED" }])
        .mockRejectedValueOnce(new Error("patients down"));

      expect(
        await load(
          createMockEvent({
            locals: {
              user: { id: 2, role: "DENTIST" },
              authToken: "dentist-tok",
            },
          }),
        ),
      ).toMatchObject({
        isDentistHome: true,
        patients: [],
        partialWarning:
          "No pudimos cargar los datos de los pacientes en este momento.",
      });

      vi.mocked(api.apiFetch)
        .mockRejectedValueOnce(
          Object.assign(new Error("HTTP error! status: 503"), { status: 503 }),
        )
        .mockResolvedValueOnce([]);

      expect(
        await load(
          createMockEvent({
            locals: {
              user: { id: 2, role: "DENTIST" },
              authToken: "dentist-tok",
            },
          }),
        ),
      ).toMatchObject({
        isDentistHome: true,
        appointments: [],
        patients: [],
        loadError: "No pudimos cargar tu jornada de hoy.",
      });
    });

    it("loads full appointments array and dentists for authenticated PATIENT", async () => {
      const mockAppointments = Array.from({ length: 12 }, (_, idx) => ({
        id: idx + 1,
        date: "2026-12-28",
        time: "10:00",
        status: "SCHEDULED",
        dentistId: 2,
      }));
      const mockDentists = [
        { id: 2, firstName: "María", lastName: "González" },
      ];

      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce(mockAppointments)
        .mockResolvedValueOnce(mockDentists);

      const result = /** @type {Record<string, any>} */ (
        await load(
          createMockEvent({
            locals: {
              user: { id: 3, role: "PATIENT", firstName: "Juan" },
              authToken: "patient-tok",
            },
          }),
        )
      );

      expect(result).toMatchObject({
        demoMode: false,
        isPatientHome: true,
        appointments: mockAppointments,
        dentists: mockDentists,
      });
      expect(result.appointments).toHaveLength(12);
      expect(typeof result.clinicNowIso).toBe("string");
      expect(result).not.toHaveProperty("partialWarning");
      expect(result).not.toHaveProperty("loadError");
      expect(api.apiFetch).toHaveBeenCalledWith("/api/appointments", {
        headers: { Authorization: "Bearer patient-tok" },
      });
      expect(api.apiFetch).toHaveBeenCalledWith("/api/dentists", {
        headers: { Authorization: "Bearer patient-tok" },
      });
    });

    it("guards non-array backend responses safely", async () => {
      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce({ unexpected: true })
        .mockResolvedValueOnce(null);

      const result = await load(
        createMockEvent({
          locals: {
            user: { id: 3, role: "PATIENT" },
            authToken: "patient-tok",
          },
        }),
      );

      expect(result).toMatchObject({
        demoMode: false,
        isPatientHome: true,
        appointments: [],
        dentists: [],
      });
    });

    it("returns partialWarning when auxiliary dentists fetch fails", async () => {
      const mockAppointments = [
        {
          id: 1,
          date: "2026-12-28",
          time: "09:00",
          status: "SCHEDULED",
          dentistId: 2,
        },
      ];

      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce(mockAppointments)
        .mockRejectedValueOnce(new Error("dentists down"));

      const result = await load(
        createMockEvent({
          locals: {
            user: { id: 3, role: "PATIENT" },
            authToken: "patient-tok",
          },
        }),
      );

      expect(result).toMatchObject({
        demoMode: false,
        isPatientHome: true,
        appointments: mockAppointments,
        dentists: [],
        partialWarning:
          "No pudimos cargar los datos de los odontólogos en este momento.",
      });
    });

    it("returns loadError when appointments fetch fails", async () => {
      vi.mocked(api.apiFetch)
        .mockRejectedValueOnce(
          Object.assign(new Error("HTTP error! status: 503"), { status: 503 }),
        )
        .mockResolvedValueOnce([]);

      const result = /** @type {Record<string, any>} */ (
        await load(
          createMockEvent({
            locals: {
              user: { id: 3, role: "PATIENT" },
              authToken: "patient-tok",
            },
          }),
        )
      );

      expect(result).toMatchObject({
        demoMode: false,
        isPatientHome: true,
        appointments: [],
        dentists: [],
        loadError: "No pudimos cargar tu próximo turno.",
      });
      expect(typeof result.clinicNowIso).toBe("string");
    });
  });

  describe("actions.cancel", () => {
    it("returns 503 fail instead of redirecting to /login when locals.backendUnavailable is true", async () => {
      const formData = new URLSearchParams({ id: "42" });
      const result = await actions.cancel(
        createMockEvent({
          request: { formData: vi.fn().mockResolvedValue(formData) },
          locals: {
            backendUnavailable: true,
            user: null,
            authToken: null,
          },
        }),
      );

      expect(result).toMatchObject({
        status: 503,
        data: {
          cancelSuccess: false,
          cancelConflict: false,
        },
      });
      expect(api.apiFetch).not.toHaveBeenCalled();
    });

    it("redirects to /login when unauthenticated or missing authToken", async () => {
      await expect(actions.cancel(createMockEvent())).rejects.toMatchObject({
        status: 303,
        location: "/login",
      });

      await expect(
        actions.cancel(
          createMockEvent({
            locals: { user: { id: 3, role: "PATIENT" }, authToken: null },
          }),
        ),
      ).rejects.toMatchObject({
        status: 303,
        location: "/login",
      });
    });

    it("returns 403 fail when user is not PATIENT", async () => {
      const formData = new URLSearchParams({ id: "10" });
      const result = await actions.cancel(
        createMockEvent({
          request: { formData: vi.fn().mockResolvedValue(formData) },
          locals: { user: { id: 1, role: "ADMIN" }, authToken: "admin-tok" },
        }),
      );

      expect(result).toMatchObject({
        status: 403,
        data: {
          cancelSuccess: false,
          cancelError: "No tenés permisos para cancelar turnos desde acá.",
        },
      });
      expect(api.apiFetch).not.toHaveBeenCalled();
    });

    it("returns 400 fail when appointment id is invalid", async () => {
      const formData = new URLSearchParams({ id: "abc" });
      const result = await actions.cancel(
        createMockEvent({
          request: { formData: vi.fn().mockResolvedValue(formData) },
          locals: {
            user: { id: 3, role: "PATIENT" },
            authToken: "patient-tok",
          },
        }),
      );

      expect(result).toMatchObject({
        status: 400,
        data: {
          cancelSuccess: false,
          cancelError: "Identificador de turno inválido.",
        },
      });
      expect(api.apiFetch).not.toHaveBeenCalled();
    });

    it("cancels appointment via PATCH and returns cancelSuccess", async () => {
      const formData = new URLSearchParams({ id: "42" });
      vi.mocked(api.apiFetch).mockResolvedValueOnce({ status: "CANCELLED" });

      const result = await actions.cancel(
        createMockEvent({
          request: { formData: vi.fn().mockResolvedValue(formData) },
          locals: {
            user: { id: 3, role: "PATIENT" },
            authToken: "patient-tok",
          },
        }),
      );

      expect(result).toEqual({ cancelSuccess: true, cancelledId: "42" });
      expect(api.apiFetch).toHaveBeenCalledWith("/api/appointments/42/cancel", {
        method: "PATCH",
        headers: { Authorization: "Bearer patient-tok" },
      });
    });

    it("returns 409 fail with cancelConflict when backend rejects with conflict", async () => {
      const formData = new URLSearchParams({ id: "42" });
      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("El turno ya no se puede cancelar."), {
          status: 409,
        }),
      );

      const result = await actions.cancel(
        createMockEvent({
          request: { formData: vi.fn().mockResolvedValue(formData) },
          locals: {
            user: { id: 3, role: "PATIENT" },
            authToken: "patient-tok",
          },
        }),
      );

      expect(result).toMatchObject({
        status: 409,
        data: {
          cancelSuccess: false,
          cancelError: "El turno ya no se puede cancelar.",
          cancelConflict: true,
        },
      });
    });

    it("maps 404, 403, and generic 400 errors accurately", async () => {
      const makeEvent = () =>
        createMockEvent({
          request: {
            formData: vi
              .fn()
              .mockResolvedValue(new URLSearchParams({ id: "42" })),
          },
          locals: {
            user: { id: 3, role: "PATIENT" },
            authToken: "patient-tok",
          },
        });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("Turno no encontrado."), { status: 404 }),
      );
      expect(await actions.cancel(makeEvent())).toMatchObject({
        status: 404,
        data: {
          cancelSuccess: false,
          cancelError: "Turno no encontrado.",
          cancelConflict: false,
        },
      });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("Acceso denegado."), { status: 403 }),
      );
      expect(await actions.cancel(makeEvent())).toMatchObject({
        status: 403,
        data: {
          cancelSuccess: false,
          cancelError: "Acceso denegado.",
          cancelConflict: false,
        },
      });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("HTTP error! status: 400"), { status: 400 }),
      );
      expect(await actions.cancel(makeEvent())).toMatchObject({
        status: 400,
        data: {
          cancelSuccess: false,
          cancelError: "No pudimos cancelar el turno.",
          cancelConflict: false,
        },
      });
    });

    it("returns 503 fail with uncertain message on backend outage/5xx", async () => {
      const formData = new URLSearchParams({ id: "42" });
      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("HTTP error! status: 500"), { status: 500 }),
      );

      const result = await actions.cancel(
        createMockEvent({
          request: { formData: vi.fn().mockResolvedValue(formData) },
          locals: {
            user: { id: 3, role: "PATIENT" },
            authToken: "patient-tok",
          },
        }),
      );

      expect(result).toMatchObject({
        status: 503,
        data: {
          cancelSuccess: false,
          cancelError:
            "No pudimos confirmar si el turno se canceló. Recargá la página para comprobar su estado antes de volver a intentarlo.",
          cancelConflict: false,
        },
      });
    });
  });

  describe("actions.updateStatus", () => {
    it("returns 503 fail when locals.backendUnavailable is true", async () => {
      const formData = new URLSearchParams({ id: "42", status: "IN_PROGRESS" });
      const result = await actions.updateStatus(
        createMockEvent({
          request: { formData: vi.fn().mockResolvedValue(formData) },
          locals: { backendUnavailable: true, user: null, authToken: null },
        }),
      );

      expect(result).toMatchObject({
        status: 503,
        data: { statusSuccess: false, statusConflict: false },
      });
      expect(api.apiFetch).not.toHaveBeenCalled();
    });

    it("redirects to /login when unauthenticated or missing authToken", async () => {
      await expect(
        actions.updateStatus(createMockEvent()),
      ).rejects.toMatchObject({ status: 303, location: "/login" });
    });

    it("returns 403 fail when user is not DENTIST", async () => {
      const formData = new URLSearchParams({ id: "10", status: "COMPLETED" });
      const result = await actions.updateStatus(
        createMockEvent({
          request: { formData: vi.fn().mockResolvedValue(formData) },
          locals: { user: { id: 3, role: "PATIENT" }, authToken: "p-tok" },
        }),
      );

      expect(result).toMatchObject({
        status: 403,
        data: { statusSuccess: false },
      });
      expect(api.apiFetch).not.toHaveBeenCalled();
    });

    it("validates appointment id and target status", async () => {
      const makeEvent = (/** @type {Record<string, string>} */ params) =>
        createMockEvent({
          request: {
            formData: vi.fn().mockResolvedValue(new URLSearchParams(params)),
          },
          locals: { user: { id: 2, role: "DENTIST" }, authToken: "d-tok" },
        });

      expect(
        await actions.updateStatus(
          makeEvent({ id: "abc", status: "COMPLETED" }),
        ),
      ).toMatchObject({
        status: 400,
        data: { statusError: "Identificador de turno inválido." },
      });

      expect(
        await actions.updateStatus(
          makeEvent({ id: "42", status: "SCHEDULED" }),
        ),
      ).toMatchObject({
        status: 400,
        data: { statusError: "Estado de turno inválido." },
      });
      expect(api.apiFetch).not.toHaveBeenCalled();
    });

    it("updates status via PATCH and returns statusSuccess", async () => {
      const formData = new URLSearchParams({ id: "42", status: "IN_PROGRESS" });
      vi.mocked(api.apiFetch).mockResolvedValueOnce({
        id: 42,
        status: "IN_PROGRESS",
      });

      const result = await actions.updateStatus(
        createMockEvent({
          request: { formData: vi.fn().mockResolvedValue(formData) },
          locals: { user: { id: 2, role: "DENTIST" }, authToken: "d-tok" },
        }),
      );

      expect(result).toEqual({
        statusSuccess: true,
        updatedId: "42",
        updatedStatus: "IN_PROGRESS",
      });
      expect(api.apiFetch).toHaveBeenCalledWith("/api/appointments/42/status", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer d-tok",
        },
        body: JSON.stringify({ status: "IN_PROGRESS" }),
      });
    });

    it("maps 409 conflict, 404/403/400, and 5xx uncertain outcomes", async () => {
      const makeEvent = () =>
        createMockEvent({
          request: {
            formData: vi
              .fn()
              .mockResolvedValue(
                new URLSearchParams({ id: "42", status: "IN_PROGRESS" }),
              ),
          },
          locals: { user: { id: 2, role: "DENTIST" }, authToken: "d-tok" },
        });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("El odontólogo ya tiene un turno en curso"), {
          status: 409,
        }),
      );
      expect(await actions.updateStatus(makeEvent())).toMatchObject({
        status: 409,
        data: {
          statusSuccess: false,
          statusError: "El odontólogo ya tiene un turno en curso",
          statusConflict: true,
        },
      });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("No encontrado"), { status: 404 }),
      );
      expect(await actions.updateStatus(makeEvent())).toMatchObject({
        status: 404,
        data: { statusSuccess: false, statusConflict: false },
      });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("Sin permisos"), { status: 403 }),
      );
      expect(await actions.updateStatus(makeEvent())).toMatchObject({
        status: 403,
        data: { statusSuccess: false, statusConflict: false },
      });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("HTTP error! status: 400"), { status: 400 }),
      );
      expect(await actions.updateStatus(makeEvent())).toMatchObject({
        status: 400,
        data: {
          statusSuccess: false,
          statusError: "No pudimos actualizar el estado del turno.",
          statusConflict: false,
        },
      });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("HTTP error! status: 500"), { status: 500 }),
      );
      expect(await actions.updateStatus(makeEvent())).toMatchObject({
        status: 503,
        data: {
          statusSuccess: false,
          statusError:
            "No pudimos confirmar si cambió el estado del turno. Recargá la página para comprobarlo antes de volver a intentarlo.",
          statusConflict: false,
        },
      });
    });
  });
});
