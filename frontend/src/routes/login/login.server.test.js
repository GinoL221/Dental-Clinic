import { describe, it, expect, vi, beforeEach } from "vitest";
import { load, actions } from "./+page.server.js";
import * as api from "../../lib/api.js";
import { createMockEvent } from "../../test/mockFactory.js";

vi.mock("../../lib/api.js", () => ({
  apiFetch: vi.fn(),
  getAuthHeaders: vi.fn((token) => ({ Authorization: `Bearer ${token}` })),
}));

describe("Login Route Server Actions & Loader", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe("load()", () => {
    it("should redirect to / if user is already logged in", async () => {
      const event = createMockEvent({
        locals: {
          user: { id: 1, email: "user@email.com", role: "PATIENT" },
        },
      });
      await expect(load(event)).rejects.toMatchObject({
        status: 303,
        location: "/",
      });
    });

    it("should return demoMode flag reflecting APP_DEMO_ENABLED", async () => {
      const prev = process.env.APP_DEMO_ENABLED;
      delete process.env.APP_DEMO_ENABLED;
      try {
        const event = createMockEvent({ locals: {} });
        expect(await load(event)).toEqual({ demoMode: false });

        process.env.APP_DEMO_ENABLED = "true";
        expect(await load(event)).toEqual({ demoMode: true });
      } finally {
        if (prev === undefined) delete process.env.APP_DEMO_ENABLED;
        else process.env.APP_DEMO_ENABLED = prev;
      }
    });
  });

  describe("actions.default", () => {
    it("should login successfully and set cookies", async () => {
      const formData = new URLSearchParams();
      formData.append("email", "admin@dentalclinic.com");
      formData.append("password", "Admin123!");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };

      const cookies = {
        set: vi.fn(),
      };

      vi.mocked(api.apiFetch).mockResolvedValue({
        id: 1,
        firstName: "Admin",
        lastName: "User",
        email: "admin@dentalclinic.com",
        role: "ADMIN",
        token: "mock-jwt-token",
      });

      const event = createMockEvent({ request, cookies });

      await expect(actions.default(event)).rejects.toMatchObject({
        status: 303,
        location: "/dashboard",
      });

      expect(api.apiFetch).toHaveBeenCalledWith("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "admin@dentalclinic.com",
          password: "Admin123!",
        }),
      });

      const expectedCookieOptions = {
        path: "/",
        httpOnly: true,
        maxAge: 36000,
        sameSite: "lax",
        secure: false,
      };

      expect(cookies.set).toHaveBeenCalledWith(
        "authToken",
        "mock-jwt-token",
        expectedCookieOptions,
      );
      expect(cookies.set).toHaveBeenCalledWith(
        "userRole",
        "ADMIN",
        expectedCookieOptions,
      );
      expect(cookies.set).toHaveBeenCalledWith(
        "userEmail",
        "admin@dentalclinic.com",
        expectedCookieOptions,
      );
    });

    it("should set secure cookie flag on HTTPS requests", async () => {
      const formData = new URLSearchParams();
      formData.append("email", "admin@dentalclinic.com");
      formData.append("password", "Admin123!");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };
      const cookies = { set: vi.fn() };

      vi.mocked(api.apiFetch).mockResolvedValue({
        id: 1,
        firstName: "Admin",
        lastName: "User",
        email: "admin@dentalclinic.com",
        role: "ADMIN",
        token: "mock-jwt-token",
      });

      const event = createMockEvent({
        request,
        cookies,
        url: new URL("https://dental-clinic.up.railway.app/login"),
      });

      await expect(actions.default(event)).rejects.toMatchObject({
        status: 303,
        location: "/dashboard",
      });

      expect(cookies.set).toHaveBeenCalledWith("authToken", "mock-jwt-token", {
        path: "/",
        httpOnly: true,
        maxAge: 36000,
        sameSite: "lax",
        secure: true,
      });
    });

    it("should return error credentials on 401", async () => {
      const formData = new URLSearchParams();
      formData.append("email", "wrong@email.com");
      formData.append("password", "wrong");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };
      const cookies = { set: vi.fn() };

      const error = Object.assign(new Error("Unauthorized"), { status: 401 });
      vi.mocked(api.apiFetch).mockRejectedValue(error);

      const event = createMockEvent({ request, cookies });
      const result = await actions.default(event);

      expect(result).toEqual({
        success: false,
        errors: {
          general: { msg: "Credenciales incorrectas" },
        },
        oldData: { email: "wrong@email.com" },
      });
    });

    it("should forward X-Client-IP and X-BFF-Auth when BFF_SHARED_SECRET is configured", async () => {
      const prev = process.env.BFF_SHARED_SECRET;
      process.env.BFF_SHARED_SECRET = "bff-secret-test";
      try {
        const formData = new URLSearchParams();
        formData.append("email", "admin@dentalclinic.com");
        formData.append("password", "Admin123!");

        const request = {
          formData: vi.fn().mockResolvedValue(formData),
        };
        const cookies = { set: vi.fn() };

        vi.mocked(api.apiFetch).mockResolvedValue({
          id: 1,
          role: "ADMIN",
          token: "mock-jwt-token",
        });

        const event = createMockEvent({
          request,
          cookies,
          getClientAddress: vi.fn(() => "203.0.113.42"),
        });

        await expect(actions.default(event)).rejects.toMatchObject({
          status: 303,
          location: "/dashboard",
        });

        expect(api.apiFetch).toHaveBeenCalledWith("/api/auth/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Client-IP": "203.0.113.42",
            "X-BFF-Auth": "bff-secret-test",
          },
          body: JSON.stringify({
            email: "admin@dentalclinic.com",
            password: "Admin123!",
          }),
        });
      } finally {
        if (prev === undefined) delete process.env.BFF_SHARED_SECRET;
        else process.env.BFF_SHARED_SECRET = prev;
      }
    });

    it("should surface backend message on 429 rate-limit responses", async () => {
      const formData = new URLSearchParams();
      formData.append("email", "admin@dentalclinic.com");
      formData.append("password", "wrong");

      const request = {
        formData: vi.fn().mockResolvedValue(formData),
      };
      const cookies = { set: vi.fn() };

      const error = Object.assign(
        new Error("Demasiados intentos en poco tiempo. Esperá unos segundos."),
        { status: 429 },
      );
      vi.mocked(api.apiFetch).mockRejectedValue(error);

      const event = createMockEvent({ request, cookies });
      const result = await actions.default(event);

      expect(result).toEqual({
        success: false,
        errors: {
          general: {
            msg: "Demasiados intentos en poco tiempo. Esperá unos segundos.",
          },
        },
        oldData: { email: "admin@dentalclinic.com" },
      });
    });

    it("redirects to a safe internal redirectTo path after login", async () => {
      const formData = new URLSearchParams();
      formData.append("email", "patient@dentalclinic.com");
      formData.append("password", "Secret123!");
      formData.append("redirectTo", "/appointments?status=SCHEDULED");

      const request = { formData: vi.fn().mockResolvedValue(formData) };
      const cookies = { set: vi.fn() };

      vi.mocked(api.apiFetch).mockResolvedValue({
        id: 2,
        role: "PATIENT",
        token: "mock-jwt-token",
      });

      const event = createMockEvent({
        request,
        cookies,
        url: new URL(
          "http://localhost/login?redirectTo=%2Fappointments%3Fstatus%3DSCHEDULED",
        ),
      });

      await expect(actions.default(event)).rejects.toMatchObject({
        status: 303,
        location: "/appointments?status=SCHEDULED",
      });
    });

    it("ignores unsafe external redirectTo targets and falls back to role default", async () => {
      const formData = new URLSearchParams();
      formData.append("email", "patient@dentalclinic.com");
      formData.append("password", "Secret123!");
      formData.append("redirectTo", "//evil.example/steal");

      const request = { formData: vi.fn().mockResolvedValue(formData) };
      const cookies = { set: vi.fn() };

      vi.mocked(api.apiFetch).mockResolvedValue({
        id: 2,
        role: "PATIENT",
        token: "mock-jwt-token",
      });

      const event = createMockEvent({
        request,
        cookies,
        url: new URL(
          "http://localhost/login?redirectTo=%2F%2Fevil.example%2Fsteal",
        ),
      });

      await expect(actions.default(event)).rejects.toMatchObject({
        status: 303,
        location: "/",
      });
    });

    it("does not redirect non-ADMIN users to /dashboard even when requested in redirectTo", async () => {
      const formData = new URLSearchParams();
      formData.append("email", "patient@dentalclinic.com");
      formData.append("password", "Secret123!");
      formData.append("redirectTo", "/dashboard");

      const request = { formData: vi.fn().mockResolvedValue(formData) };
      const cookies = { set: vi.fn() };

      vi.mocked(api.apiFetch).mockResolvedValue({
        id: 2,
        role: "PATIENT",
        token: "mock-jwt-token",
      });

      const event = createMockEvent({
        request,
        cookies,
        url: new URL("http://localhost/login?redirectTo=%2Fdashboard"),
      });

      await expect(actions.default(event)).rejects.toMatchObject({
        status: 303,
        location: "/",
      });
    });

    it("redirects directly to /users/change-password?redirectTo=... when mustChangePassword is true and redirectTo is allowed", async () => {
      const formData = new URLSearchParams();
      formData.append("email", "patient@dentalclinic.com");
      formData.append("password", "Temp123!");
      formData.append(
        "redirectTo",
        "/appointments/new?dentistId=4&date=2026-12-28",
      );

      const request = { formData: vi.fn().mockResolvedValue(formData) };
      const cookies = { set: vi.fn() };

      vi.mocked(api.apiFetch).mockResolvedValue({
        id: 2,
        role: "PATIENT",
        token: "mock-jwt-token",
        mustChangePassword: true,
      });

      const event = createMockEvent({
        request,
        cookies,
        url: new URL("http://localhost/login"),
      });

      await expect(actions.default(event)).rejects.toMatchObject({
        status: 303,
        location:
          "/users/change-password?redirectTo=%2Fappointments%2Fnew%3FdentistId%3D4%26date%3D2026-12-28",
      });
    });

    it("keeps default redirect behavior when mustChangePassword is true without an allowed redirectTo", async () => {
      const formData = new URLSearchParams();
      formData.append("email", "patient@dentalclinic.com");
      formData.append("password", "Temp123!");
      formData.append("redirectTo", "/dashboard");

      const request = { formData: vi.fn().mockResolvedValue(formData) };
      const cookies = { set: vi.fn() };

      vi.mocked(api.apiFetch).mockResolvedValue({
        id: 2,
        role: "PATIENT",
        token: "mock-jwt-token",
        mustChangePassword: true,
      });

      const event = createMockEvent({
        request,
        cookies,
        url: new URL("http://localhost/login"),
      });

      await expect(actions.default(event)).rejects.toMatchObject({
        status: 303,
        location: "/",
      });
    });
  });
});
