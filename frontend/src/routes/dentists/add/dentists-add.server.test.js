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

describe("Dentist Add Route Server Actions & Loader", () => {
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

    it("should throw 403 when PATIENT or DENTIST accesses /dentists/add directly", async () => {
      for (const role of ["PATIENT", "DENTIST"]) {
        const event = createMockEvent({
          locals: { user: { id: 2, role }, authToken: "mock-token" },
        });
        await expect(load(event)).rejects.toMatchObject({ status: 403 });
      }
    });
  });

  describe("actions.default", () => {
    it("should create dentist successfully and redirect to /dentists", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "Jane");
      formData.append("lastName", "Smith");
      formData.append("email", "jane@smith.com");
      formData.append("registrationNumber", "D999");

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
        location: "/dentists",
      });

      expect(api.apiFetch).toHaveBeenCalledWith("/api/dentists", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer mock-token",
        },
        body: JSON.stringify({
          firstName: "Jane",
          lastName: "Smith",
          email: "jane@smith.com",
          registrationNumber: "D999",
        }),
      });
    });

    it("should return temporaryPassword payload without redirecting when backend generates one", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "Jane");
      formData.append("lastName", "Smith");
      formData.append("email", "jane@smith.com");
      formData.append("registrationNumber", "D999");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      vi.mocked(api.apiFetch).mockResolvedValue({
        id: 1,
        firstName: "Jane",
        lastName: "Smith",
        email: "jane@smith.com",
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
        createdEmail: "jane@smith.com",
        createdName: "Jane Smith",
      });
    });

    it("should surface the backend error message, falling back for HTTP errors", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "Jane");
      formData.append("lastName", "Smith");
      formData.append("email", "jane@smith.com");
      formData.append("registrationNumber", "12345");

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
          "No pudimos confirmar si el odontólogo se guardó. Revisá la lista de odontólogos antes de reintentar; si dejaste la contraseña vacía, verificá el alta porque la clave temporal solo se muestra una vez.",
        oldData: expect.any(Object),
      });

      vi.mocked(api.apiFetch).mockRejectedValueOnce(
        Object.assign(new Error("HTTP error! status: 409"), { status: 409 }),
      );

      const conflictResult = await actions.default(event);
      expect(conflictResult).toEqual({
        success: false,
        error: "Ya existe un odontólogo con esa matrícula o email.",
        oldData: expect.any(Object),
      });
    });

    it("should pass through fieldErrors from the API validation error", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "J");
      formData.append("email", "not-an-email");
      formData.append("registrationNumber", "-5");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      const error = Object.assign(new Error("HTTP error! status: 400"), {
        status: 400,
        fieldErrors: {
          firstName: "El nombre debe tener al menos 2 caracteres",
          email: "El email debe ser válido",
          registrationNumber:
            "El número de matrícula debe ser un número positivo",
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
          registrationNumber:
            "El número de matrícula debe ser un número positivo",
        },
        oldData: expect.any(Object),
      });
    });
  });
});
