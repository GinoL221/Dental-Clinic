import { describe, it, expect, vi, beforeEach } from "vitest";
import { load, actions } from "./+page.server.js";
import * as api from "../../../../lib/api.js";
import { createMockEvent } from "../../../../test/mockFactory.js";

vi.mock("../../../../lib/api.js", async (importOriginal) => {
  const actual = /** @type {typeof import('../../../../lib/api.js')} */ (
    await importOriginal()
  );
  return {
    ...actual,
    apiFetch: vi.fn(),
    getAuthHeaders: vi.fn((token) => ({ Authorization: `Bearer ${token}` })),
  };
});

describe("Appointments Edit Route Server Actions & Loader", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("load()", () => {
    it("should redirect to /login if user is not authenticated", async () => {
      const event = createMockEvent({ params: { id: "1" }, locals: {} });
      await expect(load(event)).rejects.toMatchObject({
        status: 303,
        location: "/login",
      });
    });

    it("should redirect to /login if authToken is missing even when user is present", async () => {
      const event = createMockEvent({
        params: { id: "1" },
        locals: { user: { role: "ADMIN", id: 1 }, authToken: null },
      });
      await expect(load(event)).rejects.toMatchObject({
        status: 303,
        location: "/login",
      });
    });

    it("should load appointment, patients, and dentists lists if authenticated", async () => {
      const mockAppointment = {
        id: 1,
        patientId: 10,
        dentistId: 20,
        date: "2026-07-07",
        time: "10:00",
        description: "Checkup",
      };
      const mockPatients = [{ id: 10, firstName: "John" }];
      const mockDentists = [{ id: 20, firstName: "Dr. Jane" }];

      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce(mockAppointment)
        .mockResolvedValueOnce(mockPatients)
        .mockResolvedValueOnce(mockDentists)
        .mockResolvedValueOnce([]);

      const event = createMockEvent({
        params: { id: "1" },
        locals: { user: { role: "ADMIN", id: 1 }, authToken: "mock-token" },
      });

      const result = await load(event);
      expect(result).toEqual({
        appointment: mockAppointment,
        patients: mockPatients,
        dentists: mockDentists,
        treatments: [],
        treatmentsError: "",
        storedDentistIds: null,
      });

      expect(api.apiFetch).toHaveBeenNthCalledWith(1, "/api/appointments/1", {
        headers: { Authorization: "Bearer mock-token" },
      });
    });
  });

  describe("actions.default", () => {
    it("should update appointment successfully and redirect to /appointments", async () => {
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

      const event = createMockEvent({
        params: { id: "1" },
        request,
        locals: { user: { role: "ADMIN", id: 1 }, authToken: "mock-token" },
      });

      await expect(actions.default(event)).rejects.toMatchObject({
        status: 303,
        location: "/appointments",
      });

      expect(api.apiFetch).toHaveBeenCalledWith("/api/appointments/1", {
        method: "PUT",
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

    it("should surface the backend error message, falling back for HTTP errors", async () => {
      const formData = new URLSearchParams();
      formData.append("patientId", "1");
      formData.append("dentistId", "2");
      formData.append("appointmentDate", "2026-07-07");
      formData.append("appointmentTime", "10:00");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      const event = createMockEvent({
        params: { id: "1" },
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
          "No pudimos confirmar si los cambios del turno se guardaron. Revisá la lista de turnos antes de volver a intentarlo.",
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

      const event = createMockEvent({
        params: { id: "1" },
        locals: { user: { id: 1, role: "ADMIN" }, authToken: "mock-token" },
      });

      await expect(load(event)).rejects.toMatchObject({ status: 503 });
    });

    it("should pass through fieldErrors from the API validation error", async () => {
      const formData = new URLSearchParams();
      formData.append("patientId", "1");
      formData.append("dentistId", "2");
      formData.append("appointmentDate", "07/07/2026");
      formData.append("appointmentTime", "25:00");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      const error = Object.assign(new Error("HTTP error! status: 400"), {
        status: 400,
        fieldErrors: {
          date: "Formato de fecha inválido (yyyy-MM-dd)",
          time: "Formato de hora inválido (HH:mm)",
          description: "La descripción no puede exceder 500 caracteres",
        },
      });
      vi.mocked(api.apiFetch).mockRejectedValue(error);

      const event = createMockEvent({
        params: { id: "1" },
        request,
        locals: { user: { role: "ADMIN", id: 1 }, authToken: "mock-token" },
      });

      const result = await actions.default(event);
      expect(result).toEqual({
        success: false,
        fieldErrors: {
          date: "Formato de fecha inválido (yyyy-MM-dd)",
          time: "Formato de hora inválido (HH:mm)",
          description: "La descripción no puede exceder 500 caracteres",
        },
        oldData: expect.any(Object),
      });
    });
  });

  /**
   * Status-change contract (P-6c): the PUT /api/appointments/{id} DTO
   * (AppointmentRequestDTO) has NO status field, so the action performs a
   * second PATCH /api/appointments/{id}/status request after a successful PUT
   * — the same endpoint the dashboard's updateStatus action uses
   * (backend/src/main/java/com/dh/dentalClinicMVC/controller/
   * AppointmentController.java:253-...).
   */
  describe("actions.default with a status change (PATCH-after-PUT)", () => {
    /** @param {string} status */
    function formWithStatus(status) {
      const formData = new URLSearchParams();
      formData.append("patientId", "1");
      formData.append("dentistId", "2");
      formData.append("appointmentDate", "2026-07-07");
      formData.append("appointmentTime", "10:00");
      formData.append("description", "Routine Checkup");
      if (status) formData.append("status", status);
      return formData;
    }

    /** @param {URLSearchParams} formData */
    function eventWithForm(formData) {
      return createMockEvent({
        params: { id: "1" },
        request: { formData: vi.fn().mockResolvedValue(formData) },
        locals: { user: { role: "ADMIN", id: 1 }, authToken: "mock-token" },
      });
    }

    it("PUTs the appointment data and then PATCHes the new status", async () => {
      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce({ id: 1, status: "SCHEDULED" })
        .mockResolvedValueOnce({ id: 1 })
        .mockResolvedValueOnce({ id: 1, status: "IN_PROGRESS" });

      await expect(
        actions.default(eventWithForm(formWithStatus("IN_PROGRESS"))),
      ).rejects.toMatchObject({ status: 303, location: "/appointments" });

      expect(api.apiFetch).toHaveBeenCalledWith("/api/appointments/1", {
        headers: { Authorization: "Bearer mock-token" },
      });
      expect(api.apiFetch).toHaveBeenCalledWith("/api/appointments/1", {
        method: "PUT",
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
      expect(api.apiFetch).toHaveBeenCalledWith("/api/appointments/1/status", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer mock-token",
        },
        body: JSON.stringify({ status: "IN_PROGRESS" }),
      });
    });

    it("rejects an invalid transition before touching the backend", async () => {
      vi.mocked(api.apiFetch).mockResolvedValueOnce({
        id: 1,
        status: "COMPLETED",
      });

      const result = await actions.default(
        eventWithForm(formWithStatus("IN_PROGRESS")),
      );

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Completado"),
        oldData: expect.any(Object),
      });
      // Only the GET happened: neither PUT nor PATCH was called.
      expect(api.apiFetch).toHaveBeenCalledTimes(1);
    });

    it("reports a partial failure when the PATCH fails after a successful PUT", async () => {
      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce({ id: 1, status: "SCHEDULED" })
        .mockResolvedValueOnce({ id: 1 })
        .mockRejectedValueOnce(
          Object.assign(new Error("Transición de estado inválida"), {
            status: 409,
          }),
        );

      const result = await actions.default(
        eventWithForm(formWithStatus("COMPLETED")),
      );

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Transición de estado inválida"),
        reload: true,
        oldData: expect.any(Object),
      });
    });

    it("skips the status PATCH when the submitted status equals the current one", async () => {
      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce({ id: 1, status: "SCHEDULED" })
        .mockResolvedValueOnce({ id: 1 });

      await expect(
        actions.default(eventWithForm(formWithStatus("SCHEDULED"))),
      ).rejects.toMatchObject({ status: 303, location: "/appointments" });

      expect(api.apiFetch).toHaveBeenCalledTimes(2);
    });

    it("skips the status GET entirely when no status field is submitted", async () => {
      vi.mocked(api.apiFetch).mockResolvedValue({ id: 1 });

      await expect(
        actions.default(eventWithForm(formWithStatus(""))),
      ).rejects.toMatchObject({ status: 303, location: "/appointments" });

      expect(api.apiFetch).toHaveBeenCalledTimes(1);
      expect(api.apiFetch).toHaveBeenCalledWith(
        "/api/appointments/1",
        expect.objectContaining({ method: "PUT" }),
      );
    });

    it("preserves status in oldData when the outer catch handles a PUT failure", async () => {
      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce({ id: 1, status: "SCHEDULED" })
        .mockRejectedValueOnce(
          Object.assign(new Error("Ya existe un turno en ese horario"), {
            status: 409,
          }),
        );

      const result = await actions.default(
        eventWithForm(formWithStatus("IN_PROGRESS")),
      );

      expect(result).toEqual({
        success: false,
        conflict: true,
        error: "Ya existe un turno en ese horario",
        oldData: {
          patientId: "1",
          dentistId: "2",
          appointmentDate: "2026-07-07",
          appointmentTime: "10:00",
          description: "Routine Checkup",
          status: "IN_PROGRESS",
        },
      });
    });
  });
});

describe("Appointment edit: treatment contract", () => {
  beforeEach(() => vi.resetAllMocks());

  const stored = {
    id: 1,
    patientId: 10,
    dentistId: 20,
    treatmentId: 5,
    treatmentName: "Control",
    durationMinutes: 45,
    status: "SCHEDULED",
  };
  const bookable = [
    {
      id: 7,
      name: "Limpieza",
      specialty: { id: 2, name: "Clínica" },
      durations: [30],
      dentists: [],
    },
  ];

  /** @param {string} role @param {any} [catalogue] */
  async function loadFor(role, catalogue) {
    vi.mocked(api.apiFetch).mockImplementation(async (url) => {
      if (url === "/api/appointments/1") return stored;
      if (url === "/api/treatments/bookable") return bookable;
      if (url === "/api/treatments") {
        if (catalogue instanceof Error) throw catalogue;
        return catalogue;
      }
      return [];
    });
    return /** @type {any} */ (
      await load(
        createMockEvent({
          params: { id: "1" },
          locals: { user: { id: 20, role }, authToken: "t" },
        }),
      )
    );
  }

  it("asks administration's catalogue who performs the stored treatment", async () => {
    const result = await loadFor("ADMIN", [
      { id: 5, dentists: [{ id: 20 }, { id: 21 }] },
    ]);
    expect(result).toMatchObject({
      treatments: bookable,
      treatmentsError: "",
      storedDentistIds: [20, 21],
    });
  });

  it("reports a catalogue failure and keeps the appointment", async () => {
    const result = await loadFor("ADMIN", new TypeError("fetch failed"));
    expect(result).toMatchObject({
      appointment: stored,
      treatmentsError: "No pudimos cargar las prestaciones.",
      storedDentistIds: null,
    });
  });

  it("never asks the administrative catalogue for a dentist", async () => {
    const result = await loadFor("DENTIST", new Error("unused"));
    expect(result.storedDentistIds).toBeNull();
    expect(api.apiFetch).not.toHaveBeenCalledWith(
      "/api/treatments",
      expect.anything(),
    );
  });

  /** @param {string} query @param {any} [saved] */
  async function put(query, saved = { id: 1 }) {
    vi.mocked(api.apiFetch).mockResolvedValue(saved);
    const event = createMockEvent({
      params: { id: "1" },
      request: {
        formData: vi.fn().mockResolvedValue(new URLSearchParams(query)),
      },
      locals: { user: { id: 1, role: "ADMIN" }, authToken: "t" },
    });
    let result;
    try {
      result = await actions.default(event);
    } catch (thrown) {
      result = thrown;
    }
    const call = vi
      .mocked(api.apiFetch)
      .mock.calls.find(([, options]) => options?.method === "PUT");
    return { result, body: JSON.parse(String(call?.[1]?.body)) };
  }

  const move =
    "patientId=10&dentistId=21&appointmentDate=2030-07-09&appointmentTime=10:15";
  const moved = {
    patientId: 10,
    dentistId: 21,
    date: "2030-07-09",
    time: "10:15",
    description: "",
  };

  it("omits the treatment when the stored one is kept", async () => {
    const { result, body } = await put(`${move}&treatmentId=`);
    expect(result).toMatchObject({ status: 303 });
    expect(body).toEqual(moved);
  });

  it("sends a newly chosen treatment and duration", async () => {
    const { body } = await put(`${move}&treatmentId=7&durationMinutes=90`);
    expect(body).toEqual({ ...moved, treatmentId: 7, durationMinutes: 90 });
  });

  it.each(["abc", "-30", "0"])(
    "rejects the duration %s without calling the backend",
    async (value) => {
      const result = await actions.default(
        createMockEvent({
          params: { id: "1" },
          request: {
            formData: vi
              .fn()
              .mockResolvedValue(
                new URLSearchParams(
                  `${move}&treatmentId=7&status=IN_PROGRESS&durationMinutes=${value}`,
                ),
              ),
          },
          locals: { user: { id: 1, role: "ADMIN" }, authToken: "t" },
        }),
      );
      expect(result).toMatchObject({
        success: false,
        error: "La duración elegida no es válida. Elegí una de las opciones.",
        oldData: { treatmentId: "7", status: "IN_PROGRESS" },
      });
      expect(result).not.toHaveProperty("oldData.durationMinutes");
      expect(api.apiFetch).not.toHaveBeenCalled();
    },
  );

  it.each([null, {}, "<!doctype html>", { id: 2 }])(
    "never announces a change from the answer %j",
    async (saved) => {
      const { result } = await put(`${move}&treatmentId=7`, saved);
      expect(result).toMatchObject({
        success: false,
        error:
          "No pudimos confirmar si los cambios del turno se guardaron. Revisá la lista de turnos antes de volver a intentarlo.",
        oldData: { treatmentId: "7" },
      });
    },
  );
});

describe("Appointment edit: status outcome", () => {
  beforeEach(() => vi.resetAllMocks());

  const changeStatus = () =>
    actions.default(
      createMockEvent({
        params: { id: "1" },
        request: {
          formData: vi
            .fn()
            .mockResolvedValue(new URLSearchParams("status=COMPLETED")),
        },
        locals: { user: { id: 1, role: "ADMIN" }, authToken: "t" },
      }),
    );

  it.each([
    ["is null", null],
    ["is empty", ""],
    ["is of another appointment", { id: 2 }],
  ])(
    "does not confirm a status change whose receipt %s, nor reload",
    async (_name, receipt) => {
      vi.mocked(api.apiFetch)
        .mockResolvedValueOnce({ id: 1, status: "SCHEDULED" })
        .mockResolvedValueOnce({ id: 1 })
        .mockResolvedValueOnce(receipt);

      const result = /** @type {any} */ (await changeStatus());

      expect(result.success).toBe(false);
      expect(result.error).toContain("no pudimos confirmar");
      expect(result).not.toHaveProperty("reload");
    },
  );

  it.each([
    ["SCHEDULED", true],
    ["IN_PROGRESS", false],
    ["COMPLETED", false],
    ["CANCELLED", false],
  ])(
    "asks the full catalogue for a %s appointment: %s",
    async (status, asked) => {
      vi.mocked(api.apiFetch).mockImplementation(async (url) =>
        url === "/api/appointments/1" ? { id: 1, status, treatmentId: 5 } : [],
      );

      await load(
        createMockEvent({
          params: { id: "1" },
          locals: { user: { id: 1, role: "ADMIN" }, authToken: "t" },
        }),
      );

      expect(
        vi
          .mocked(api.apiFetch)
          .mock.calls.some(([url]) => url === "/api/treatments"),
      ).toBe(asked);
    },
  );
});
