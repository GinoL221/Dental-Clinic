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

describe("Appointments Route Server Loader & Actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("load()", () => {
    it("should redirect to /login if user is not authenticated", async () => {
      const event = createMockEvent({ locals: {} });
      await expect(load(event)).rejects.toMatchObject({
        status: 303,
        location: "/login",
      });
    });

    it("should load appointments list if authenticated", async () => {
      const mockAppointments = [
        { id: 1, date: "2026-07-07T10:00:00", description: "Cleaning" },
      ];
      const mockPatients = [{ id: 10, firstName: "John" }];
      const mockDentists = [{ id: 20, firstName: "Dr. Jane" }];

      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce(mockAppointments)
        .mockResolvedValueOnce(mockPatients)
        .mockResolvedValueOnce(mockDentists);

      const event = createMockEvent({
        locals: {
          user: { role: "ADMIN", id: 1, email: "admin@clinic.com" },
          authToken: "mock-token",
        },
      });

      const result = await load(event);
      expect(result).toEqual({
        appointments: mockAppointments,
        patients: mockPatients,
        dentists: mockDentists,
        user: { role: "ADMIN", id: 1, email: "admin@clinic.com" },
        clinicNowIso: expect.any(String),
      });
      expect(api.apiFetch).toHaveBeenNthCalledWith(1, "/api/appointments", {
        headers: { Authorization: "Bearer mock-token" },
      });
    });

    it("should resolve current PATIENT name from locals.user without calling /api/patients", async () => {
      const mockAppointments = [
        {
          id: 10,
          patientId: 6,
          dentistId: 2,
          date: "2026-07-07",
          time: "10:00",
          description: "Control",
          status: "SCHEDULED",
        },
      ];
      const mockDentists = [{ id: 2, firstName: "Ana", lastName: "García" }];

      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce(mockAppointments)
        .mockResolvedValueOnce(mockDentists);

      const patientUser = {
        id: 6,
        firstName: "Juan",
        lastName: "Pérez",
        email: "juan.perez@email.com",
        role: "PATIENT",
      };

      const event = createMockEvent({
        locals: {
          user: patientUser,
          authToken: "patient-token",
        },
      });

      const result = await load(event);
      expect(result).toEqual({
        appointments: mockAppointments,
        patients: [{ id: 6, firstName: "Juan", lastName: "Pérez" }],
        dentists: mockDentists,
        user: patientUser,
        clinicNowIso: expect.any(String),
      });
      expect(api.apiFetch).toHaveBeenCalledTimes(2);
      expect(api.apiFetch).toHaveBeenNthCalledWith(1, "/api/appointments", {
        headers: { Authorization: "Bearer patient-token" },
      });
      expect(api.apiFetch).toHaveBeenNthCalledWith(2, "/api/dentists", {
        headers: { Authorization: "Bearer patient-token" },
      });
    });

    it("should load full /api/appointments and /api/patients without calling /api/dentists for DENTIST", async () => {
      const mockAppointments = [
        {
          id: 21,
          patientId: 10,
          dentistId: 2,
          date: "2026-12-28",
          time: "09:30",
          status: "SCHEDULED",
        },
      ];
      const mockPatients = [
        { id: 10, firstName: "Lucía", lastName: "Demo", cardIdentity: 1234 },
      ];

      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce(mockAppointments)
        .mockResolvedValueOnce(mockPatients);

      const dentistUser = {
        id: 2,
        firstName: "María",
        lastName: "González",
        role: "DENTIST",
      };

      const result = await load(
        createMockEvent({
          locals: { user: dentistUser, authToken: "dentist-token" },
        }),
      );

      expect(result).toEqual({
        appointments: mockAppointments,
        patients: mockPatients,
        dentists: [],
        user: dentistUser,
        clinicNowIso: expect.any(String),
      });
      expect(api.apiFetch).toHaveBeenCalledTimes(2);
      expect(api.apiFetch).toHaveBeenNthCalledWith(1, "/api/appointments", {
        headers: { Authorization: "Bearer dentist-token" },
      });
      expect(api.apiFetch).toHaveBeenNthCalledWith(2, "/api/patients", {
        headers: { Authorization: "Bearer dentist-token" },
      });
    });

    it("should redirect to /login if authToken is missing even when user is present", async () => {
      const event = createMockEvent({
        locals: {
          user: { role: "ADMIN", id: 1, email: "admin@clinic.com" },
          authToken: null,
        },
      });
      await expect(load(event)).rejects.toMatchObject({
        status: 303,
        location: "/login",
      });
    });
  });

  describe("actions.delete", () => {
    it("should delete an appointment successfully", async () => {
      const formData = new URLSearchParams();
      formData.append("id", "1");
      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      vi.mocked(api.apiFetch).mockResolvedValue("Appointment deleted");

      const event = createMockEvent({
        request,
        locals: {
          user: { role: "ADMIN", id: 1 },
          authToken: "mock-token",
        },
      });

      const result = await actions.delete(event);
      expect(result).toEqual({ success: true });
      expect(api.apiFetch).toHaveBeenCalledWith("/api/appointments/1", {
        method: "DELETE",
        headers: { Authorization: "Bearer mock-token" },
      });
    });

    it("should return structured failure with fallback message when delete fails with generic HTTP error", async () => {
      const formData = new URLSearchParams();
      formData.append("id", "99");
      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      vi.mocked(api.apiFetch).mockRejectedValue(
        Object.assign(new Error("HTTP error! status: 500"), { status: 500 }),
      );

      const event = createMockEvent({
        request,
        locals: {
          user: { id: 1, role: "ADMIN" },
          authToken: "mock-token",
        },
      });

      const result = await actions.delete(event);
      expect(result).toEqual({
        success: false,
        error:
          "No pudimos confirmar si el turno se eliminó. Recargá la lista para comprobar su estado antes de volver a intentarlo.",
      });
    });

    it("should surface useful backend error message when delete fails", async () => {
      const formData = new URLSearchParams();
      formData.append("id", "99");
      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      vi.mocked(api.apiFetch).mockRejectedValue(
        Object.assign(new Error("Turno no encontrado con ID: 99"), {
          status: 404,
        }),
      );

      const event = createMockEvent({
        request,
        locals: {
          user: { id: 1, role: "ADMIN" },
          authToken: "mock-token",
        },
      });

      const result = await actions.delete(event);
      expect(result).toEqual({
        success: false,
        error: "Turno no encontrado con ID: 99",
      });
    });
  });

  describe("actions.cancel", () => {
    it("should redirect to /login if unauthenticated", async () => {
      const formData = new URLSearchParams();
      formData.append("id", "5");
      const event = createMockEvent({
        request: { formData: vi.fn().mockResolvedValue(formData) },
        locals: {},
      });
      await expect(actions.cancel(event)).rejects.toMatchObject({
        status: 303,
        location: "/login",
      });
    });

    it("should fail with 403 if role is not PATIENT", async () => {
      const formData = new URLSearchParams();
      formData.append("id", "5");
      const event = createMockEvent({
        request: { formData: vi.fn().mockResolvedValue(formData) },
        locals: { user: { id: 1, role: "ADMIN" }, authToken: "admin-token" },
      });
      const result = await actions.cancel(event);
      expect(result).toMatchObject({
        status: 403,
        data: {
          cancelSuccess: false,
          cancelError: "No tenés permisos para cancelar turnos desde acá.",
        },
      });
      expect(api.apiFetch).not.toHaveBeenCalled();
    });

    it("should fail with 400 if appointment id is invalid", async () => {
      const formData = new URLSearchParams();
      formData.append("id", "abc");
      const event = createMockEvent({
        request: { formData: vi.fn().mockResolvedValue(formData) },
        locals: { user: { id: 6, role: "PATIENT" }, authToken: "p-token" },
      });
      const result = await actions.cancel(event);
      expect(result).toMatchObject({
        status: 400,
        data: {
          cancelSuccess: false,
          cancelError: "Identificador de turno inválido.",
        },
      });
      expect(api.apiFetch).not.toHaveBeenCalled();
    });

    it("should cancel appointment via PATCH for PATIENT", async () => {
      const formData = new URLSearchParams();
      formData.append("id", "5");
      vi.mocked(api.apiFetch).mockResolvedValue({ id: 5, status: "CANCELLED" });

      const event = createMockEvent({
        request: { formData: vi.fn().mockResolvedValue(formData) },
        locals: { user: { id: 6, role: "PATIENT" }, authToken: "p-token" },
      });

      const result = await actions.cancel(event);
      expect(result).toEqual({ cancelSuccess: true, cancelledId: "5" });
      expect(api.apiFetch).toHaveBeenCalledWith("/api/appointments/5/cancel", {
        method: "PATCH",
        headers: { Authorization: "Bearer p-token" },
      });
    });

    it("should return fail(409) with cancelConflict=true on conflict", async () => {
      const formData = new URLSearchParams();
      formData.append("id", "5");
      vi.mocked(api.apiFetch).mockRejectedValue(
        Object.assign(new Error("El turno ya no se puede cancelar."), {
          status: 409,
        }),
      );

      const event = createMockEvent({
        request: { formData: vi.fn().mockResolvedValue(formData) },
        locals: { user: { id: 6, role: "PATIENT" }, authToken: "p-token" },
      });

      const result = await actions.cancel(event);
      expect(result).toMatchObject({
        status: 409,
        data: {
          cancelSuccess: false,
          cancelError: "El turno ya no se puede cancelar.",
          cancelConflict: true,
        },
      });
    });

    it("should return fail(503) with honest uncertain message on 5xx error", async () => {
      const formData = new URLSearchParams();
      formData.append("id", "5");
      vi.mocked(api.apiFetch).mockRejectedValue(
        Object.assign(new Error("HTTP error! status: 500"), { status: 500 }),
      );

      const event = createMockEvent({
        request: { formData: vi.fn().mockResolvedValue(formData) },
        locals: { user: { id: 6, role: "PATIENT" }, authToken: "p-token" },
      });

      const result = await actions.cancel(event);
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

    it("should return fail(404) when backend reports appointment not found", async () => {
      const formData = new URLSearchParams();
      formData.append("id", "77");
      vi.mocked(api.apiFetch).mockRejectedValue(
        Object.assign(new Error("Turno no encontrado."), { status: 404 }),
      );

      const event = createMockEvent({
        request: { formData: vi.fn().mockResolvedValue(formData) },
        locals: { user: { id: 6, role: "PATIENT" }, authToken: "p-token" },
      });

      const result = await actions.cancel(event);
      expect(result).toMatchObject({
        status: 404,
        data: {
          cancelSuccess: false,
          cancelError: "Turno no encontrado.",
          cancelConflict: false,
        },
      });
    });
  });

  describe("actions.updateStatus", () => {
    it("allows DENTIST and ADMIN, rejects PATIENT with 403", async () => {
      const makeEvent = (/** @type {string} */ role) =>
        createMockEvent({
          request: {
            formData: vi
              .fn()
              .mockResolvedValue(
                new URLSearchParams({ id: "5", status: "COMPLETED" }),
              ),
          },
          locals: { user: { id: 2, role }, authToken: "tok" },
        });

      expect(await actions.updateStatus(makeEvent("PATIENT"))).toMatchObject({
        status: 403,
        data: { statusSuccess: false },
      });

      vi.mocked(api.apiFetch).mockResolvedValueOnce({
        id: 5,
        status: "COMPLETED",
      });
      expect(await actions.updateStatus(makeEvent("DENTIST"))).toEqual({
        statusSuccess: true,
        updatedId: "5",
        updatedStatus: "COMPLETED",
      });

      vi.mocked(api.apiFetch).mockResolvedValueOnce({
        id: 5,
        status: "COMPLETED",
      });
      expect(await actions.updateStatus(makeEvent("ADMIN"))).toEqual({
        statusSuccess: true,
        updatedId: "5",
        updatedStatus: "COMPLETED",
      });
    });

    it("returns fail(409) with statusConflict=true and fail(503) on uncertain errors", async () => {
      const makeEvent = () =>
        createMockEvent({
          request: {
            formData: vi
              .fn()
              .mockResolvedValue(
                new URLSearchParams({ id: "5", status: "IN_PROGRESS" }),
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
        Object.assign(new Error("HTTP error! status: 500"), { status: 500 }),
      );
      expect(await actions.updateStatus(makeEvent())).toMatchObject({
        status: 503,
        data: {
          statusSuccess: false,
          statusConflict: false,
        },
      });
    });
  });
});
