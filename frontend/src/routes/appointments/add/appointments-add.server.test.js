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

const TREATMENTS = [
  {
    id: 3,
    name: "Control",
    specialty: { id: 1, name: "Clínica" },
    durations: [30],
    dentists: [{ id: 2, firstName: "Jane", lastName: "Doe" }],
  },
];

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
        .mockResolvedValueOnce(mockDentists)
        .mockResolvedValueOnce(TREATMENTS);

      const event = /** @type {any} */ ({
        locals: { user: { role: "ADMIN", id: 1 }, authToken: "mock-token" },
      });

      const result = await load(event);
      expect(result).toEqual({
        patients: mockPatients,
        dentists: mockDentists,
        treatments: TREATMENTS,
        treatmentsError: "",
        isPatient: false,
        user: { role: "ADMIN", id: 1 },
      });
      expect(api.apiFetch).toHaveBeenNthCalledWith(
        3,
        "/api/treatments/bookable",
        { headers: { Authorization: "Bearer mock-token" } },
      );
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
        .mockResolvedValueOnce(mockDentists)
        .mockResolvedValueOnce(TREATMENTS);

      const user = { id: 2, role: "DENTIST", firstName: "María" };
      const event = /** @type {any} */ ({
        locals: { user, authToken: "dentist-token" },
      });

      const result = await load(event);
      expect(result).toEqual({
        patients: mockPatients,
        dentists: mockDentists,
        treatments: TREATMENTS,
        treatmentsError: "",
        isPatient: false,
        user,
        initialDentistId: "2",
        clinicNowIso: expect.any(String),
      });
    });

    it("should not call /api/patients if role is PATIENT and return isPatient=true", async () => {
      const mockDentists = [{ id: 2, firstName: "Dr. Jane" }];
      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce(mockDentists)
        .mockResolvedValueOnce(TREATMENTS);

      const user = { id: 5, role: "PATIENT", firstName: "Ana" };
      const event = /** @type {any} */ ({
        locals: { user, authToken: "mock-token" },
      });

      const result = await load(event);
      expect(result).toEqual({
        patients: [],
        dentists: mockDentists,
        treatments: TREATMENTS,
        treatmentsError: "",
        isPatient: true,
        user,
        initialDentistId: null,
        initialDate: "",
        fromCover: false,
        clinicNowIso: expect.any(String),
      });
      expect(api.apiFetch).toHaveBeenCalledTimes(2);
      expect(api.apiFetch).toHaveBeenCalledWith("/api/dentists", {
        headers: { Authorization: "Bearer mock-token" },
      });
    });

    it("should preselect dentist, day and fromCover for PATIENT without asking for times yet", async () => {
      const futureDate = getUpcomingClinicWeekdays(new Date(), 2)[1].value;
      const mockDentists = [{ id: 2, firstName: "Ana", lastName: "García" }];

      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce(mockDentists)
        .mockResolvedValueOnce(TREATMENTS);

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
        treatments: TREATMENTS,
        treatmentsError: "",
        isPatient: true,
        user,
        initialDentistId: "2",
        initialDate: futureDate,
        fromCover: true,
        clinicNowIso: expect.any(String),
      });
      // Times depend on the treatment, which is chosen on the page.
      expect(api.apiFetch).toHaveBeenCalledTimes(2);
    });

    it("should ignore invalid dentistId and past/invalid date query params without preloading availability", async () => {
      const mockDentists = [{ id: 2, firstName: "Ana", lastName: "García" }];
      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce(mockDentists)
        .mockResolvedValueOnce(TREATMENTS);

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
        treatments: TREATMENTS,
        treatmentsError: "",
        isPatient: true,
        user,
        initialDentistId: null,
        initialDate: "",
        fromCover: false,
        clinicNowIso: expect.any(String),
      });
      expect(api.apiFetch).toHaveBeenCalledTimes(2);
    });

    it.each([
      ["an outage", Object.assign(new Error("boom"), { status: 503 })],
      ["a lost connection", new TypeError("fetch failed")],
      ["an unexpected body", null],
    ])(
      "tells a catalogue that failed to load apart from an empty one: %s",
      async (_name, failure) => {
        const api_ = vi.mocked(api.apiFetch).mockResolvedValueOnce([]);
        if (failure) api_.mockRejectedValueOnce(failure);
        else api_.mockResolvedValueOnce({ message: "?" });

        const result = await load(
          /** @type {any} */ ({
            locals: { user: { id: 5, role: "PATIENT" }, authToken: "t" },
          }),
        );
        expect(result).toMatchObject({
          treatments: [],
          treatmentsError: "No pudimos cargar las prestaciones.",
        });
      },
    );
  });

  describe("actions.default", () => {
    it("should create appointment successfully and redirect to /appointments", async () => {
      const formData = new URLSearchParams();
      formData.append("patientId", "1");
      formData.append("dentistId", "2");
      formData.append("treatmentId", "3");
      formData.append("durationMinutes", "30");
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
          treatmentId: 3,
          durationMinutes: 30,
        }),
      });
    });

    it("should force dentistId from locals.user.id when user role is DENTIST", async () => {
      const formData = new URLSearchParams();
      formData.append("patientId", "1");
      formData.append("dentistId", "999");
      formData.append("treatmentId", "3");
      formData.append("durationMinutes", "30");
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
          treatmentId: 3,
          durationMinutes: 30,
        }),
      });
    });

    it("should auto-bind patientId from locals.user.id when user role is PATIENT", async () => {
      const formData = new URLSearchParams();
      formData.append("dentistId", "2");
      formData.append("treatmentId", "3");
      formData.append("durationMinutes", "30");
      formData.append("appointmentDate", "2026-07-07");
      formData.append("appointmentTime", "10:00");
      formData.append("description", "Routine Checkup");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      const created = {
        id: 10,
        treatmentId: 3,
        treatmentName: "Control",
        durationMinutes: 30,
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
          treatmentId: 3,
          durationMinutes: 30,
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
        formData.append("treatmentId", "3");
        formData.append("durationMinutes", "30");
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
      formData.append("treatmentId", "3");
      formData.append("durationMinutes", "30");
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
      formData.append("treatmentId", "3");
      formData.append("durationMinutes", "30");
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
        conflict: true,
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

    it.each([
      ["ADMIN", "patientId=1&dentistId=2", { patientId: 1, dentistId: 2 }],
      ["DENTIST", "patientId=1&dentistId=9", { patientId: 1, dentistId: 7 }],
    ])(
      "sends the chosen treatment and duration for %s",
      async (role, people, ids) => {
        vi.mocked(api.apiFetch).mockResolvedValue({ id: 1 });
        const formData = new URLSearchParams(
          `${people}&treatmentId=5&durationMinutes=90&appointmentDate=2030-07-08&appointmentTime=10:15`,
        );
        await expect(
          actions.default(
            /** @type {any} */ ({
              request: { formData: async () => formData },
              locals: { user: { id: 7, role }, authToken: "t" },
            }),
          ),
        ).rejects.toMatchObject({ status: 303 });
        const [url, options] = vi.mocked(api.apiFetch).mock.calls[0];
        expect(url).toBe("/api/appointments");
        expect(JSON.parse(String(options?.body))).toEqual({
          ...ids,
          date: "2030-07-08",
          time: "10:15",
          description: "",
          treatmentId: 5,
          durationMinutes: 90,
        });
      },
    );

    it.each(["ADMIN", "PATIENT", "DENTIST"])(
      "rejects an invalid duration from %s without calling the backend",
      async (role) => {
        const result = await actions.default(
          /** @type {any} */ ({
            request: {
              formData: async () =>
                new URLSearchParams("treatmentId=5&durationMinutes=abc"),
            },
            locals: { user: { id: 1, role }, authToken: "t" },
          }),
        );
        expect(result).toMatchObject({
          success: false,
          error: "La duración elegida no es válida. Elegí una de las opciones.",
          oldData: { treatmentId: "5" },
        });
        expect(api.apiFetch).not.toHaveBeenCalled();
      },
    );

    it.each([null, {}, "<!doctype html>", { id: "x" }])(
      "never announces a staff booking from the answer %j",
      async (receipt) => {
        vi.mocked(api.apiFetch).mockResolvedValueOnce(receipt);
        const result = await actions.default(
          /** @type {any} */ ({
            request: {
              formData: async () => new URLSearchParams("treatmentId=5"),
            },
            locals: { user: { id: 1, role: "ADMIN" }, authToken: "t" },
          }),
        );
        expect(result).toMatchObject({
          success: false,
          error:
            "No pudimos confirmar si el turno se guardó. Revisá la lista de turnos antes de volver a intentarlo.",
          oldData: { treatmentId: "5" },
        });
      },
    );

    it.each([400, 404, 409])(
      "shows the %i message of the backend as it comes",
      async (status) => {
        vi.mocked(api.apiFetch).mockRejectedValueOnce(
          Object.assign(new Error("Elegí otra prestación."), { status }),
        );
        const result = await actions.default(
          /** @type {any} */ ({
            request: { formData: async () => new URLSearchParams() },
            locals: { user: { id: 1, role: "ADMIN" }, authToken: "t" },
          }),
        );
        expect(result).toMatchObject({ error: "Elegí otra prestación." });
      },
    );
  });
});
