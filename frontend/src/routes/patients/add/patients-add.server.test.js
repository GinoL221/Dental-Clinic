import { describe, it, expect, vi, beforeEach } from "vitest";
import { load, actions } from "./+page.server.js";
import * as api from "../../../lib/api.js";
import { createMockEvent } from "../../../test/mockFactory.js";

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

describe("Patient Add Route Server Actions & Loader", () => {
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

    it("should redirect to /login if authToken is missing even when user is present", async () => {
      const event = createMockEvent({
        locals: { user: { role: "ADMIN", id: 1 }, authToken: null },
      });
      await expect(load(event)).rejects.toMatchObject({
        status: 303,
        location: "/login",
      });
    });

    it("should return empty object if authenticated as ADMIN", async () => {
      const event = createMockEvent({
        locals: { user: { id: 1, role: "ADMIN" }, authToken: "mock-token" },
      });
      const result = await load(event);
      expect(result).toEqual({});
    });

    it("should throw 403 when PATIENT or DENTIST accesses /patients/add directly", async () => {
      for (const role of ["PATIENT", "DENTIST"]) {
        const event = createMockEvent({
          locals: { user: { id: 2, role }, authToken: "mock-token" },
        });
        await expect(load(event)).rejects.toMatchObject({ status: 403 });
      }
    });
  });

  describe("actions.default", () => {
    it("should create patient successfully and redirect to /patients", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "Jane");
      formData.append("lastName", "Doe");
      formData.append("email", "jane@doe.com");
      formData.append("cardIdentity", "12345678");
      formData.append("street", "Av. Siempreviva");
      formData.append("number", "742");
      formData.append("location", "Springfield");
      formData.append("province", "IL");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      vi.mocked(api.apiFetch).mockResolvedValue({ id: 1 });

      const event = createMockEvent({
        request,
        locals: { user: { role: "ADMIN", id: 1 }, authToken: "mock-token" },
      });

      await expect(actions.default(event)).rejects.toMatchObject({
        status: 303,
        location: "/patients",
      });

      expect(api.apiFetch).toHaveBeenCalledWith("/api/patients", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer mock-token",
        },
        body: expect.any(String),
      });
    });

    it("should return temporaryPassword payload without redirecting when backend generates one", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "Jane");
      formData.append("lastName", "Doe");
      formData.append("email", "jane@doe.com");
      formData.append("cardIdentity", "12345678");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      vi.mocked(api.apiFetch).mockResolvedValue({
        id: 1,
        firstName: "Jane",
        lastName: "Doe",
        email: "jane@doe.com",
        temporaryPassword: "TempPass!12345",
      });

      const event = createMockEvent({
        request,
        locals: { user: { role: "ADMIN", id: 1 }, authToken: "mock-token" },
      });

      const result = await actions.default(event);
      expect(result).toEqual({
        created: true,
        temporaryPassword: "TempPass!12345",
        createdEmail: "jane@doe.com",
        createdName: "Jane Doe",
      });
    });

    it("should return error when backend returns 409 conflict", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "Jane");
      formData.append("lastName", "Doe");
      formData.append("email", "jane@doe.com");
      formData.append("cardIdentity", "12345678");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      const error = Object.assign(new Error("HTTP error! status: 409"), {
        status: 409,
      });
      vi.mocked(api.apiFetch).mockRejectedValue(error);

      const event = createMockEvent({
        request,
        locals: { user: { role: "ADMIN", id: 1 }, authToken: "mock-token" },
      });

      const result = await actions.default(event);
      expect(result).toEqual({
        success: false,
        error: "Ya existe un paciente con ese DNI o email.",
        oldData: expect.any(Object),
      });
    });

    it("should surface the backend error message, returning uncertain copy on 500 and conflict fallback on 409", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "Jane");
      formData.append("lastName", "Doe");
      formData.append("email", "jane@doe.com");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      const event = createMockEvent({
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
          "No pudimos confirmar si el paciente se guardó. Revisá la lista de pacientes antes de reintentar; si dejaste la contraseña vacía, verificá el alta porque la clave temporal solo se muestra una vez.",
        oldData: expect.any(Object),
      });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("HTTP error! status: 409"), { status: 409 }),
      );

      const conflictResult = await actions.default(event);
      expect(conflictResult).toEqual({
        success: false,
        error: "Ya existe un paciente con ese DNI o email.",
        oldData: expect.any(Object),
      });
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
