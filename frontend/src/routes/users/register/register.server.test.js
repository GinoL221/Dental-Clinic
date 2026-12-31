import { describe, it, expect, vi, beforeEach } from "vitest";
import { load, actions } from "./+page.server.js";
import * as api from "../../../lib/api.js";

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

describe("Register Route Server Actions & Loader", () => {
  const NORMAL = {
    demoMode: false,
    demoResetEnabled: false,
    appointmentReasons: [],
  };

  /** @param {() => Promise<any>} answer what the register endpoint does */
  function mockRegister(answer) {
    vi.mocked(api.apiFetch).mockImplementation((endpoint) =>
      endpoint === "/api/auth/demo-config" ? Promise.resolve(NORMAL) : answer(),
    );
  }

  beforeEach(() => {
    vi.resetAllMocks();
    mockRegister(() => Promise.resolve({ id: 2 }));
  });

  describe("load()", () => {
    it("should redirect to / if user is already logged in", async () => {
      const event = /** @type {any} */ ({
        locals: {
          user: { id: 1, email: "user@email.com", role: "PATIENT" },
        },
      });
      await expect(load(event)).rejects.toMatchObject({
        status: 303,
        location: "/",
      });
    });

    it("should return empty object if user is not logged in", async () => {
      const event = /** @type {any} */ ({ locals: {} });
      const result = await load(event);
      expect(result).toEqual({});
    });
  });

  describe("actions.default", () => {
    it("should register successfully and redirect to /login", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "Jane");
      formData.append("lastName", "Doe");
      formData.append("email", "jane@email.com");
      formData.append("password", "Jane123!");
      formData.append("confirmPassword", "Jane123!");
      formData.append("cardIdentity", "98765432");
      formData.append("phone", "\u00a011 1234-5678 ");
      formData.append("street", "Oak St");
      formData.append("number", "456");
      formData.append("location", "Metropolis");
      formData.append("province", "NY");
      formData.append("role", "PATIENT");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      mockRegister(() =>
        Promise.resolve({
          id: 2,
          firstName: "Jane",
          lastName: "Doe",
          email: "jane@email.com",
        }),
      );

      const event = /** @type {any} */ ({ request });

      await expect(actions.default(event)).rejects.toMatchObject({
        status: 303,
        location: "/login?registered=true",
      });

      expect(api.apiFetch).toHaveBeenCalledWith("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: "Jane",
          lastName: "Doe",
          email: "jane@email.com",
          password: "Jane123!",
          role: "PATIENT",
          cardIdentity: 98765432,
          phone: "11 1234-5678",
          address: {
            street: "Oak St",
            number: 456,
            location: "Metropolis",
            province: "NY",
          },
        }),
      });
    });

    it("should surface the backend message when the register call fails", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "Jane");
      formData.append("lastName", "Doe");
      formData.append("email", "existing@email.com");
      formData.append("password", "Jane123!");
      formData.append("confirmPassword", "Jane123!");

      formData.append("phone", "11 1234-5678");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      const error = /** @type {any} */ (
        new Error("El email ya está registrado")
      );
      error.status = 400;
      mockRegister(() => Promise.reject(error));

      const event = /** @type {any} */ ({ request });
      const result = await actions.default(event);

      expect(result).toEqual({
        success: false,
        errors: {
          general: { msg: "El email ya está registrado" },
        },
        oldData: {
          firstName: "Jane",
          lastName: "Doe",
          email: "existing@email.com",
          role: "PATIENT",
          cardIdentity: "",
          phone: "11 1234-5678",
          street: "",
          number: "",
          location: "",
          province: "",
        },
      });
    });

    it("should fall back to a generic message when apiFetch fabricates a synthetic HTTP error string", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "Jane");
      formData.append("lastName", "Doe");
      formData.append("email", "jane@email.com");
      formData.append("password", "Jane123!");
      formData.append("confirmPassword", "Jane123!");

      formData.append("phone", "11 1234-5678");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      const error = /** @type {any} */ (new Error("HTTP error! status: 500"));
      error.status = 500;
      mockRegister(() => Promise.reject(error));

      const event = /** @type {any} */ ({ request });
      const result = /** @type {any} */ (await actions.default(event));

      expect(result).toEqual({
        success: false,
        errors: {
          general: {
            msg: "No pudimos confirmar si la cuenta se registró. Probá iniciar sesión o verificá antes de volver a registrarte.",
          },
        },
        oldData: {
          firstName: "Jane",
          lastName: "Doe",
          email: "jane@email.com",
          role: "PATIENT",
          cardIdentity: "",
          phone: "11 1234-5678",
          street: "",
          number: "",
          location: "",
          province: "",
        },
      });
      expect(result.errors.general.msg).not.toContain("HTTP error!");
    });

    it("should forward X-Client-IP and X-BFF-Auth when BFF_SHARED_SECRET is configured", async () => {
      const prev = process.env.BFF_SHARED_SECRET;
      process.env.BFF_SHARED_SECRET = "bff-secret-reg";
      try {
        const formData = new URLSearchParams();
        formData.append("firstName", "Jane");
        formData.append("lastName", "Doe");
        formData.append("email", "jane@email.com");
        formData.append("password", "Jane123!");
        formData.append("confirmPassword", "Jane123!");
        formData.append("role", "PATIENT");

        const request = {
          formData: vi.fn().mockResolvedValue(formData),
        };

        mockRegister(() => Promise.resolve({ id: 2 }));

        const event = /** @type {any} */ ({
          request,
          getClientAddress: vi.fn(() => "203.0.113.55"),
        });

        await expect(actions.default(event)).rejects.toMatchObject({
          status: 303,
          location: "/login?registered=true",
        });

        expect(api.apiFetch).toHaveBeenCalledWith("/api/auth/register", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Client-IP": "203.0.113.55",
            "X-BFF-Auth": "bff-secret-reg",
          },
          body: JSON.stringify({
            firstName: "Jane",
            lastName: "Doe",
            email: "jane@email.com",
            password: "Jane123!",
            role: "PATIENT",
          }),
        });
      } finally {
        if (prev === undefined) delete process.env.BFF_SHARED_SECRET;
        else process.env.BFF_SHARED_SECRET = prev;
      }
    });

    it("should short-circuit on confirmPassword mismatch without calling apiFetch", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "Jane");
      formData.append("lastName", "Doe");
      formData.append("email", "jane@email.com");
      formData.append("password", "Jane123!");
      formData.append("confirmPassword", "Different123!");

      formData.append("phone", "11 1234-5678");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      const event = /** @type {any} */ ({ request });
      const result = /** @type {any} */ (await actions.default(event));

      expect(api.apiFetch).not.toHaveBeenCalledWith(
        "/api/auth/register",
        expect.anything(),
      );
      expect(result).toEqual({
        success: false,
        errors: {
          general: { msg: "Las contraseñas no coinciden" },
        },
        oldData: {
          firstName: "Jane",
          lastName: "Doe",
          email: "jane@email.com",
          role: "PATIENT",
          cardIdentity: "",
          phone: "11 1234-5678",
          street: "",
          number: "",
          location: "",
          province: "",
        },
      });
    });

    it("should propagate safe redirectTo from form data to /login?registered=true&redirectTo=...", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "Jane");
      formData.append("lastName", "Doe");
      formData.append("email", "jane@email.com");
      formData.append("password", "Jane123!");
      formData.append("confirmPassword", "Jane123!");
      formData.append(
        "redirectTo",
        "/appointments/new?dentistId=5&date=2026-12-28",
      );

      const request = { formData: vi.fn().mockResolvedValue(formData) };
      mockRegister(() => Promise.resolve({ id: 2 }));

      await expect(
        actions.default(/** @type {any} */ ({ request })),
      ).rejects.toMatchObject({
        status: 303,
        location:
          "/login?registered=true&redirectTo=%2Fappointments%2Fnew%3FdentistId%3D5%26date%3D2026-12-28",
      });
    });

    it("should propagate safe redirectTo from url searchParams when hidden field is empty", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "Jane");
      formData.append("lastName", "Doe");
      formData.append("email", "jane@email.com");
      formData.append("password", "Jane123!");
      formData.append("confirmPassword", "Jane123!");

      const request = { formData: vi.fn().mockResolvedValue(formData) };
      const url = new URL(
        "http://localhost/users/register?redirectTo=%2Fappointments",
      );
      mockRegister(() => Promise.resolve({ id: 2 }));

      await expect(
        actions.default(/** @type {any} */ ({ request, url })),
      ).rejects.toMatchObject({
        status: 303,
        location: "/login?registered=true&redirectTo=%2Fappointments",
      });
    });

    it("should ignore unsafe external redirectTo on registration success", async () => {
      const formData = new URLSearchParams();
      formData.append("firstName", "Jane");
      formData.append("lastName", "Doe");
      formData.append("email", "jane@email.com");
      formData.append("password", "Jane123!");
      formData.append("confirmPassword", "Jane123!");
      formData.append("redirectTo", "https://evil.example/phish");

      const request = { formData: vi.fn().mockResolvedValue(formData) };
      mockRegister(() => Promise.resolve({ id: 2 }));

      await expect(
        actions.default(/** @type {any} */ ({ request })),
      ).rejects.toMatchObject({
        status: 303,
        location: "/login?registered=true",
      });
    });
  });
});
