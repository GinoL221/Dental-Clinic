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

describe("Patient Edit Route Server Actions & Loader", () => {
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

    it("should load patient details if authenticated as ADMIN", async () => {
      const mockPatient = {
        id: 1,
        firstName: "John",
        lastName: "Doe",
        email: "john@doe.com",
      };
      vi.mocked(api.apiFetch).mockResolvedValue(mockPatient);

      const event = createMockEvent({
        params: { id: "1" },
        locals: { user: { id: 1, role: "ADMIN" }, authToken: "mock-token" },
      });

      const result = await load(event);
      expect(result).toEqual({ patient: mockPatient });
      expect(api.apiFetch).toHaveBeenCalledWith("/api/patients/1", {
        headers: { Authorization: "Bearer mock-token" },
      });
    });

    it("should load own patient details if authenticated as PATIENT", async () => {
      const mockPatient = {
        id: 1,
        firstName: "John",
        lastName: "Doe",
        email: "john@doe.com",
      };
      vi.mocked(api.apiFetch).mockResolvedValue(mockPatient);

      const event = createMockEvent({
        params: { id: "1" },
        locals: {
          user: { id: 1, role: "PATIENT" },
          authToken: "patient-token",
        },
      });

      const result = await load(event);
      expect(result).toEqual({ patient: mockPatient });
    });

    it("should throw 403 when DENTIST accesses /patients/edit/[id] directly", async () => {
      const event = createMockEvent({
        params: { id: "1" },
        locals: {
          user: { id: 2, role: "DENTIST" },
          authToken: "dentist-token",
        },
      });

      await expect(load(event)).rejects.toMatchObject({ status: 403 });
      expect(api.apiFetch).not.toHaveBeenCalled();
    });
  });

  describe("actions.default", () => {
    it("should update patient successfully and redirect to /patients", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "Jane");
      formData.append("lastName", "Doe");
      formData.append("email", "jane@doe.com");
      formData.append("cardIdentity", "12345678");
      formData.append("admissionDate", "2026-07-07");
      formData.append("street", "Av. Siempreviva");
      formData.append("number", "742");
      formData.append("location", "Springfield");
      formData.append("province", "IL");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      vi.mocked(api.apiFetch).mockResolvedValue("Patient updated");

      const event = createMockEvent({
        params: { id: "1" },
        request,
        locals: { user: { role: "ADMIN", id: 1 }, authToken: "mock-token" },
      });

      await expect(actions.default(event)).rejects.toMatchObject({
        status: 303,
        location: "/patients",
      });

      expect(api.apiFetch).toHaveBeenCalledWith("/api/patients/1", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer mock-token",
        },
        body: expect.any(String),
      });
    });

    it("should redirect PATIENT to own edit page with ?saved=true on success", async () => {
      const formData = new URLSearchParams({
        firstName: "Jane",
        lastName: "Doe",
        email: "jane@doe.com",
        cardIdentity: "12345678",
        admissionDate: "2026-07-07",
      });

      vi.mocked(api.apiFetch).mockResolvedValueOnce("Patient updated");

      const event = createMockEvent({
        params: { id: "1" },
        request: { formData: vi.fn().mockResolvedValue(formData) },
        locals: {
          user: { id: 1, role: "PATIENT" },
          authToken: "patient-token",
        },
      });

      await expect(actions.default(event)).rejects.toMatchObject({
        status: 303,
        location: "/patients/edit/1?saved=true",
      });
    });

    it("should redirect ADMIN to /patients on success", async () => {
      const formData = new URLSearchParams({
        firstName: "Jane",
        lastName: "Doe",
        email: "jane@doe.com",
        cardIdentity: "12345678",
        admissionDate: "2026-07-07",
      });

      vi.mocked(api.apiFetch).mockResolvedValueOnce("Patient updated");

      const event = createMockEvent({
        params: { id: "1" },
        request: { formData: vi.fn().mockResolvedValue(formData) },
        locals: { user: { id: 9, role: "ADMIN" }, authToken: "admin-token" },
      });

      await expect(actions.default(event)).rejects.toMatchObject({
        status: 303,
        location: "/patients",
      });
    });

    it("should surface the backend error message, falling back for HTTP errors", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "Jane");
      formData.append("lastName", "Doe");
      formData.append("email", "jane@doe.com");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      const event = createMockEvent({
        params: { id: "1" },
        request,
        locals: { user: { role: "ADMIN", id: 1 }, authToken: "mock-token" },
      });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("El email ya está registrado"), {
          status: 409,
        }),
      );

      const result = await actions.default(event);
      expect(result).toEqual({
        success: false,
        error: "El email ya está registrado",
        oldData: expect.any(Object),
      });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("HTTP error! status: 500"), { status: 500 }),
      );

      const fallbackResult = await actions.default(event);
      expect(fallbackResult).toEqual({
        success: false,
        error:
          "No pudimos confirmar si los cambios del paciente se guardaron. Revisá la lista de pacientes antes de volver a intentarlo.",
        oldData: expect.any(Object),
      });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("HTTP error! status: 400"), { status: 400 }),
      );

      const clientFallbackResult = await actions.default(event);
      expect(clientFallbackResult).toEqual({
        success: false,
        error: "Error al actualizar el paciente.",
        oldData: expect.any(Object),
      });
    });

    it("throws SvelteKit 503 HttpError when load() hits a backend outage", async () => {
      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("HTTP error! status: 503"), { status: 503 }),
      );

      const event = createMockEvent({
        params: { id: "42" },
        locals: { user: { id: 1, role: "ADMIN" }, authToken: "mock-token" },
      });

      await expect(load(event)).rejects.toMatchObject({ status: 503 });
    });

    it("should pass through fieldErrors from the API validation error", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "J");
      formData.append("email", "not-an-email");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      const error = Object.assign(new Error("HTTP error! status: 400"), {
        status: 400,
        fieldErrors: {
          firstName: "El nombre debe tener al menos 2 caracteres",
          email: "El email debe ser válido",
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
          firstName: "El nombre debe tener al menos 2 caracteres",
          email: "El email debe ser válido",
        },
        oldData: expect.any(Object),
      });
    });
  });

  it("trims a pasted phone, sends it to the API and keeps it in the form after an error", async () => {
    const formData = new URLSearchParams({
      firstName: "Jane",
      lastName: "Doe",
      email: "jane@doe.com",
      cardIdentity: "12345678",
      phone: "\u00a011 1234-5678 ",
    });
    vi.mocked(api.apiFetch).mockRejectedValue(
      Object.assign(new Error("HTTP error! status: 409"), { status: 409 }),
    );

    const result = /** @type {any} */ (
      await actions.default(
        createMockEvent({
          params: { id: "1" },
          request: { formData: vi.fn().mockResolvedValue(formData) },
          locals: { user: { role: "ADMIN", id: 1 }, authToken: "mock-token" },
        }),
      )
    );

    const options = /** @type {any} */ (
      vi.mocked(api.apiFetch).mock.calls[0][1]
    );
    expect(JSON.parse(options.body).phone).toBe("11 1234-5678");
    expect(result.oldData.phone).toBe("11 1234-5678");
  });
});
