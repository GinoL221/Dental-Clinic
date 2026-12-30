import { describe, it, expect, vi, beforeEach } from "vitest";
import { load, actions } from "./+page.server.js";
import * as api from "../../../lib/api.js";
import { getUpcomingClinicWeekdays } from "../../../lib/utils/clinicClock.js";

vi.mock("../../../lib/api.js", async (importOriginal) => {
  const actual = /** @type {typeof import('../../../lib/api.js')} */ (
    await importOriginal()
  );
  return {
    ...actual,
    apiFetch: vi.fn(),
    getAuthHeaders: vi.fn((token) => ({ Authorization: `Bearer ${token}` })),
  };
});

describe("Appointments Add Route Server Actions & Loader", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("load()", () => {
    it("should redirect to /login if user is not authenticated", async () => {
      const event = /** @type {any} */ ({ locals: {} });
      await expect(load(event)).rejects.toMatchObject({
        status: 303,
        location: "/login",
      });
    });

    it("should redirect to /login if authToken is missing even when user is present", async () => {
      const event = /** @type {any} */ ({
        locals: { user: { role: "ADMIN", id: 1 }, authToken: null },
      });
      await expect(load(event)).rejects.toMatchObject({
        status: 303,
        location: "/login",
      });
    });

    it("should load patients and dentists lists if authenticated", async () => {
      const mockPatients = [{ id: 1, firstName: "John" }];
      const mockDentists = [{ id: 2, firstName: "Dr. Jane" }];

      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce(mockPatients)
        .mockResolvedValueOnce(mockDentists);

      const event = /** @type {any} */ ({
        locals: { user: { role: "ADMIN", id: 1 }, authToken: "mock-token" },
      });

      const result = await load(event);
      expect(result).toEqual({
        patients: mockPatients,
        dentists: mockDentists,
        isPatient: false,
        user: { role: "ADMIN", id: 1 },
      });
      expect(api.apiFetch).toHaveBeenNthCalledWith(1, "/api/patients", {
        headers: { Authorization: "Bearer mock-token" },
      });
      expect(api.apiFetch).toHaveBeenNthCalledWith(2, "/api/dentists", {
        headers: { Authorization: "Bearer mock-token" },
      });
    });

    it("should return initialDentistId and clinicNowIso for DENTIST", async () => {
      const mockPatients = [{ id: 1, firstName: "Juan" }];
      const mockDentists = [{ id: 2, firstName: "María" }];

      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce(mockPatients)
        .mockResolvedValueOnce(mockDentists);

      const user = { id: 2, role: "DENTIST", firstName: "María" };
      const event = /** @type {any} */ ({
        locals: { user, authToken: "dentist-token" },
      });

      const result = await load(event);
      expect(result).toEqual({
        patients: mockPatients,
        dentists: mockDentists,
        isPatient: false,
        user,
        initialDentistId: "2",
        clinicNowIso: expect.any(String),
      });
    });

    it("should not call /api/patients if role is PATIENT and return isPatient=true", async () => {
      const mockDentists = [{ id: 2, firstName: "Dr. Jane" }];
      vi.mocked(api.apiFetch).mockResolvedValueOnce(mockDentists);

      const user = { id: 5, role: "PATIENT", firstName: "Ana" };
      const event = /** @type {any} */ ({
        locals: { user, authToken: "mock-token" },
      });

      const result = await load(event);
      expect(result).toEqual({
        patients: [],
        dentists: mockDentists,
        isPatient: true,
        user,
        initialDentistId: null,
        initialDate: "",
        fromCover: false,
        initialSlots: null,
        initialSlotsError: "",
        clinicNowIso: expect.any(String),
      });
      expect(api.apiFetch).toHaveBeenCalledTimes(1);
      expect(api.apiFetch).toHaveBeenCalledWith("/api/dentists", {
        headers: { Authorization: "Bearer mock-token" },
      });
    });

    it("should preselect dentistId, valid weekday date, fromCover and preload availability for PATIENT", async () => {
      const futureDate = getUpcomingClinicWeekdays(new Date(), 2)[1].value;
      const mockDentists = [{ id: 2, firstName: "Ana", lastName: "García" }];
      const mockSlots = ["09:00", "09:30", "14:00"];

      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce(mockDentists)
        .mockResolvedValueOnce(mockSlots);

      const user = { id: 5, role: "PATIENT", firstName: "Ana" };
      const url = new URL(
        `http://localhost/appointments/add?dentistId=2&date=${futureDate}&fromCover=1`,
      );
      const event = /** @type {any} */ ({
        locals: { user, authToken: "mock-token" },
        url,
      });

      const result = await load(event);
      expect(result).toEqual({
        patients: [],
        dentists: mockDentists,
        isPatient: true,
        user,
        initialDentistId: "2",
        initialDate: futureDate,
        fromCover: true,
        initialSlots: mockSlots,
        initialSlotsError: "",
        clinicNowIso: expect.any(String),
      });
      expect(api.apiFetch).toHaveBeenNthCalledWith(
        2,
        `/api/appointments/availability?dentistId=2&date=${encodeURIComponent(futureDate)}`,
        { headers: { Authorization: "Bearer mock-token" } },
      );
    });

    it("should ignore invalid dentistId and past/invalid date query params without preloading availability", async () => {
      const mockDentists = [{ id: 2, firstName: "Ana", lastName: "García" }];
      vi.mocked(api.apiFetch).mockResolvedValueOnce(mockDentists);

      const user = { id: 5, role: "PATIENT", firstName: "Ana" };
      const url = new URL(
        "http://localhost/appointments/add?dentistId=999&date=2020-01-01&fromCover=0",
      );
      const event = /** @type {any} */ ({
        locals: { user, authToken: "mock-token" },
        url,
      });

      const result = await load(event);
      expect(result).toEqual({
        patients: [],
        dentists: mockDentists,
        isPatient: true,
        user,
        initialDentistId: null,
        initialDate: "",
        fromCover: false,
        initialSlots: null,
        initialSlotsError: "",
        clinicNowIso: expect.any(String),
      });
      expect(api.apiFetch).toHaveBeenCalledTimes(1);
    });

    it("should surface initialSlotsError when availability preload fails for PATIENT", async () => {
      const futureDate = getUpcomingClinicWeekdays(new Date(), 2)[1].value;
      const mockDentists = [{ id: 2, firstName: "Ana", lastName: "García" }];

      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce(mockDentists)
        .mockRejectedValueOnce(
          Object.assign(new Error("HTTP error! status: 503"), { status: 503 }),
        );

      const user = { id: 5, role: "PATIENT", firstName: "Ana" };
      const url = new URL(
        `http://localhost/appointments/add?dentistId=2&date=${futureDate}`,
      );
      const event = /** @type {any} */ ({
        locals: { user, authToken: "mock-token" },
        url,
      });

      const result = await load(event);
      expect(result).toEqual({
        patients: [],
        dentists: mockDentists,
        isPatient: true,
        user,
        initialDentistId: "2",
        initialDate: futureDate,
        fromCover: false,
        initialSlots: null,
        initialSlotsError:
          "No pudimos consultar los horarios libres en este momento.",
        clinicNowIso: expect.any(String),
      });
    });
  });

  describe("actions.default", () => {
    it("should create appointment successfully and redirect to /appointments", async () => {
      const formData = new URLSearchParams();
      formData.append("patientId", "1");
      formData.append("dentistId", "2");
      formData.append("appointmentDate", "2026-07-07");
      formData.append("appointmentTime", "10:00");
      formData.append("description", "Routine Checkup");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      vi.mocked(api.apiFetch).mockResolvedValue({ id: 1 });

      const event = /** @type {any} */ ({
        request,
        locals: { user: { role: "ADMIN", id: 1 }, authToken: "mock-token" },
      });

      await expect(actions.default(event)).rejects.toMatchObject({
        status: 303,
        location: "/appointments",
      });

      expect(api.apiFetch).toHaveBeenCalledWith("/api/appointments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer mock-token",
        },
        body: JSON.stringify({
          patientId: 1,
          dentistId: 2,
          date: "2026-07-07",
          time: "10:00",
          description: "Routine Checkup",
        }),
      });
    });

    it("should force dentistId from locals.user.id when user role is DENTIST", async () => {
      const formData = new URLSearchParams();
      formData.append("patientId", "1");
      formData.append("dentistId", "999");
      formData.append("appointmentDate", "2026-12-28");
      formData.append("appointmentTime", "10:00");
      formData.append("description", "Control");

      vi.mocked(api.apiFetch).mockResolvedValue({ id: 50 });

      const event = /** @type {any} */ ({
        request: { formData: vi.fn().mockResolvedValue(formData) },
        locals: { user: { id: 2, role: "DENTIST" }, authToken: "d-tok" },
      });

      await expect(actions.default(event)).rejects.toMatchObject({
        status: 303,
        location: "/appointments",
      });

      expect(api.apiFetch).toHaveBeenCalledWith("/api/appointments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer d-tok",
        },
        body: JSON.stringify({
          patientId: 1,
          dentistId: 2,
          date: "2026-12-28",
          time: "10:00",
          description: "Control",
        }),
      });
    });

    it("should auto-bind patientId from locals.user.id when user role is PATIENT", async () => {
      const formData = new URLSearchParams();
      formData.append("dentistId", "2");
      formData.append("appointmentDate", "2026-07-07");
      formData.append("appointmentTime", "10:00");
      formData.append("description", "Routine Checkup");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      const created = {
        id: 10,
        patientId: 42,
        dentistId: 2,
        date: "2026-07-07",
        time: "10:00",
        description: "Routine Checkup",
        status: "SCHEDULED",
      };
      vi.mocked(api.apiFetch).mockResolvedValue(created);

      const event = /** @type {any} */ ({
        request,
        locals: {
          user: { id: 42, role: "PATIENT" },
          authToken: "mock-token",
        },
      });

      const result = await actions.default(event);
      expect(result).toEqual({
        success: true,
        confirmedAppointment: created,
      });

      expect(api.apiFetch).toHaveBeenCalledWith("/api/appointments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer mock-token",
        },
        body: JSON.stringify({
          patientId: 42,
          dentistId: 2,
          date: "2026-07-07",
          time: "10:00",
          description: "Routine Checkup",
        }),
      });
    });

    it.each([
      ["an empty 201/204 body", null],
      ["an HTML 200 body", "<!doctype html><html></html>"],
      ["an object without an id", { date: "2026-07-07", time: "10:00" }],
      ["an object without a date", { id: 10, time: "10:00" }],
      ["an object without a time", { id: 10, date: "2026-07-07" }],
    ])(
      "should report an uncertain PATIENT booking when the receipt is %s",
      async (_label, receipt) => {
        const formData = new URLSearchParams();
        formData.append("dentistId", "2");
        formData.append("appointmentDate", "2026-07-07");
        formData.append("appointmentTime", "10:00");

        const event = /** @type {any} */ ({
          request: { formData: vi.fn().mockResolvedValue(formData) },
          locals: {
            user: { id: 42, role: "PATIENT" },
            authToken: "mock-token",
          },
        });
        vi.mocked(api.apiFetch).mockResolvedValueOnce(receipt);

        await expect(actions.default(event)).resolves.toEqual({
          success: false,
          conflict: false,
          uncertain: true,
          error:
            "No pudimos confirmar si el turno se guardó. Revisá la lista de turnos antes de volver a intentarlo.",
          oldData: expect.any(Object),
        });
      },
    );

    it("should set conflict and uncertain flags for PATIENT creation failures", async () => {
      const formData = new URLSearchParams();
      formData.append("dentistId", "2");
      formData.append("appointmentDate", "2026-07-07");
      formData.append("appointmentTime", "10:00");

      const event = /** @type {any} */ ({
        request: { formData: vi.fn().mockResolvedValue(formData) },
        locals: { user: { id: 42, role: "PATIENT" }, authToken: "mock-token" },
      });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("Ese horario ya está ocupado."), {
          status: 409,
        }),
      );

      const conflictResult = await actions.default(event);
      expect(conflictResult).toEqual({
        success: false,
        conflict: true,
        uncertain: false,
        error: "Ese horario ya está ocupado.",
        oldData: expect.any(Object),
      });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("HTTP error! status: 500"), { status: 500 }),
      );

      const uncertainResult = await actions.default(event);
      expect(uncertainResult).toEqual({
        success: false,
        conflict: false,
        uncertain: true,
        error:
          "No pudimos confirmar si el turno se guardó. Revisá la lista de turnos antes de volver a intentarlo.",
        oldData: expect.any(Object),
      });
    });

    it("should surface the backend error message, falling back for HTTP errors", async () => {
      const formData = new URLSearchParams();
      formData.append("patientId", "1");
      formData.append("dentistId", "2");
      formData.append("appointmentDate", "2026-07-07");
      formData.append("appointmentTime", "10:00");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      const event = /** @type {any} */ ({
        request,
        locals: { user: { role: "ADMIN", id: 1 }, authToken: "mock-token" },
      });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("El odontólogo no existe"), { status: 404 }),
      );

      const result = await actions.default(event);
      expect(result).toEqual({
        success: false,
        error: "El odontólogo no existe",
        oldData: expect.any(Object),
      });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("HTTP error! status: 500"), { status: 500 }),
      );

      const fallbackResult = await actions.default(event);
      expect(fallbackResult).toEqual({
        success: false,
        error:
          "No pudimos confirmar si el turno se guardó. Revisá la lista de turnos antes de volver a intentarlo.",
        oldData: expect.any(Object),
      });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("HTTP error! status: 409"), { status: 409 }),
      );

      const conflictResult = await actions.default(event);
      expect(conflictResult).toEqual({
        success: false,
        error:
          "Ya existe una cita en esa fecha y hora o los datos son inválidos.",
        oldData: expect.any(Object),
      });
    });

    it("throws SvelteKit 503 HttpError when load() hits a backend outage", async () => {
      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("HTTP error! status: 503"), { status: 503 }),
      );

      const event = /** @type {any} */ ({
        locals: { user: { id: 1, role: "PATIENT" }, authToken: "mock-token" },
      });

      await expect(load(event)).rejects.toMatchObject({ status: 503 });
    });

    it("should pass through fieldErrors from the API validation error", async () => {
      const formData = new URLSearchParams();
      formData.append("appointmentDate", "07/07/2026");
      formData.append("appointmentTime", "25:00");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      const error = Object.assign(new Error("HTTP error! status: 400"), {
        status: 400,
        fieldErrors: {
          patientId: "El paciente es requerido",
          dentistId: "El odontólogo es requerido",
          date: "Formato de fecha inválido (yyyy-MM-dd)",
          time: "Formato de hora inválido (HH:mm)",
        },
      });
      vi.mocked(api.apiFetch).mockRejectedValue(error);

      const event = /** @type {any} */ ({
        request,
        locals: { user: { role: "ADMIN", id: 1 }, authToken: "mock-token" },
      });

      const result = await actions.default(event);
      expect(result).toEqual({
        success: false,
        fieldErrors: {
          patientId: "El paciente es requerido",
          dentistId: "El odontólogo es requerido",
          date: "Formato de fecha inválido (yyyy-MM-dd)",
          time: "Formato de hora inválido (HH:mm)",
        },
        oldData: expect.any(Object),
      });
    });
  });
});
