import { describe, it, expect, vi, beforeEach } from "vitest";
import { handle } from "./hooks.server.js";
import * as api from "./lib/api.js";
import { createMockEvent } from "./test/mockFactory.js";

vi.mock("./lib/api.js", async (importOriginal) => {
  const actual = /** @type {typeof import('./lib/api.js')} */ (
    await importOriginal()
  );
  return {
    ...actual,
    apiFetch: vi.fn(),
    getAuthHeaders: vi.fn((token) => ({ Authorization: `Bearer ${token}` })),
  };
});

describe("Server Hooks", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("should redirect to /login if token is missing on guarded route", async () => {
    const event = createMockEvent({
      url: new URL("http://localhost/dashboard"),
      cookies: {
        get: vi.fn().mockReturnValue(undefined),
      },
    });
    const resolve = vi.fn();

    await expect(handle({ event, resolve })).rejects.toMatchObject({
      status: 303,
      location: "/login?redirectTo=%2Fdashboard",
    });
    expect(event.locals.user).toBeNull();
    expect(event.locals.authToken).toBeNull();
  });

  it("should allow public routes without token", async () => {
    const event = createMockEvent({
      url: new URL("http://localhost/login"),
      cookies: {
        get: vi.fn().mockReturnValue(undefined),
      },
    });
    const resolve = vi.fn().mockResolvedValue("resolved response");

    const result = await handle({ event, resolve });
    expect(result).toBe("resolved response");
    expect(event.locals.user).toBeNull();
    expect(event.locals.authToken).toBeNull();
  });

  it("should populate event.locals.user with the five-field profile and keep the token private on event.locals.authToken", async () => {
    const event = createMockEvent({
      url: new URL("http://localhost/dashboard"),
      cookies: {
        get: vi.fn().mockImplementation((name) => {
          if (name === "authToken") return "valid-token";
          if (name === "userRole") return "ADMIN";
          if (name === "userEmail") return "admin@clinic.com";
        }),
      },
    });
    const resolve = vi.fn().mockResolvedValue("resolved response");

    const safeProfile = {
      id: 1,
      firstName: "Admin",
      lastName: "User",
      email: "admin@clinic.com",
      role: "ADMIN",
    };

    vi.mocked(api.apiFetch).mockResolvedValue(safeProfile);
    vi.mocked(api.getAuthHeaders).mockImplementation((token) => ({
      Authorization: `Bearer ${token}`,
    }));

    const result = await handle({ event, resolve });

    expect(api.apiFetch).toHaveBeenCalledWith("/api/auth/me", {
      headers: { Authorization: "Bearer valid-token" },
    });
    expect(result).toBe("resolved response");
    expect(event.locals.user).toEqual(safeProfile);
    expect(event.locals.authToken).toBe("valid-token");
    expect(event.locals.user).not.toHaveProperty("token");
    expect(JSON.stringify(event.locals.user)).not.toContain("valid-token");
  });

  it("should clear auth cookies, null both locals, and redirect to /login when the session is stale on a guarded route", async () => {
    const event = createMockEvent({
      url: new URL("http://localhost/dashboard"),
      cookies: {
        get: vi.fn().mockImplementation((name) => {
          if (name === "authToken") return "stale-token";
        }),
        delete: vi.fn(),
      },
    });
    const resolve = vi.fn();

    const staleError = Object.assign(new Error("Unauthorized"), {
      status: 401,
    });
    vi.mocked(api.apiFetch).mockRejectedValue(staleError);

    await expect(handle({ event, resolve })).rejects.toMatchObject({
      status: 303,
      location: "/login?redirectTo=%2Fdashboard",
    });

    expect(event.locals.user).toBeNull();
    expect(event.locals.authToken).toBeNull();
    expect(event.cookies.delete).toHaveBeenCalledWith("authToken", {
      path: "/",
    });
    expect(event.cookies.delete).toHaveBeenCalledWith("userRole", {
      path: "/",
    });
    expect(event.cookies.delete).toHaveBeenCalledWith("userEmail", {
      path: "/",
    });
  });

  it("should clear auth cookies and resolve without redirecting when the session is stale on a public route", async () => {
    const event = createMockEvent({
      url: new URL("http://localhost/login"),
      cookies: {
        get: vi.fn().mockImplementation((name) => {
          if (name === "authToken") return "stale-token";
        }),
        delete: vi.fn(),
      },
    });
    const resolve = vi.fn().mockResolvedValue("resolved response");

    const staleError = Object.assign(new Error("Unauthorized"), {
      status: 401,
    });
    vi.mocked(api.apiFetch).mockRejectedValue(staleError);

    const result = await handle({ event, resolve });

    expect(result).toBe("resolved response");
    expect(event.locals.user).toBeNull();
    expect(event.locals.authToken).toBeNull();
    expect(event.cookies.delete).toHaveBeenCalledWith("authToken", {
      path: "/",
    });
  });

  it.each([
    [
      "503 Service Unavailable",
      Object.assign(new Error("HTTP error! status: 503"), {
        status: 503,
        kind: "http",
      }),
    ],
    [
      "500 Internal Server Error",
      Object.assign(new Error("Internal"), { status: 500, kind: "http" }),
    ],
    [
      "network failure",
      Object.assign(new TypeError("fetch failed"), { kind: "network" }),
    ],
    [
      "timeout failure",
      Object.assign(new Error("Timeout"), { kind: "timeout" }),
    ],
    [
      "malformed JSON",
      Object.assign(
        new SyntaxError("Invalid JSON response from /api/auth/me"),
        {
          kind: "parse",
        },
      ),
    ],
  ])(
    "preserves auth cookies, marks outage, and applies security headers on guarded GET during backend outage (%s)",
    async (_label, outageError) => {
      const event = createMockEvent({
        url: new URL("http://localhost/dashboard"),
        cookies: {
          get: vi.fn((name) =>
            name === "authToken" ? "valid-token" : undefined,
          ),
          delete: vi.fn(),
        },
      });
      const resolve = vi
        .fn()
        .mockResolvedValue(new Response("503 page", { status: 503 }));

      vi.mocked(api.apiFetch).mockRejectedValue(outageError);

      const res = await handle({ event, resolve });

      expect(res.status).toBe(503);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("x-frame-options")).toBe("DENY");
      expect(event.cookies.delete).not.toHaveBeenCalled();
      expect(event.locals.user).toBeNull();
      expect(event.locals.authToken).toBeNull();
      expect(event.locals.backendUnavailable).toBe(true);
    },
  );

  it("fails closed with 503 Response and security headers on guarded POST during backend outage", async () => {
    const event = createMockEvent({
      url: new URL("http://localhost/appointments"),
      request: { method: "POST" },
      cookies: {
        get: vi.fn((name) =>
          name === "authToken" ? "valid-token" : undefined,
        ),
        delete: vi.fn(),
      },
    });
    const resolve = vi.fn();

    vi.mocked(api.apiFetch).mockRejectedValue(
      Object.assign(new Error("HTTP error! status: 503"), {
        status: 503,
        kind: "http",
      }),
    );

    const res = await handle({ event, resolve });

    expect(res.status).toBe(503);
    expect(resolve).not.toHaveBeenCalled();
    expect(event.cookies.delete).not.toHaveBeenCalled();
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(event.locals.backendUnavailable).toBe(true);
  });

  it.each([
    ["null empty 204 body", null],
    ["plain HTML proxy body", "<html><body>502</body></html>"],
    ["object missing role", { id: 1, email: "a@b.test" }],
  ])(
    "fails closed as outage without clearing cookies when /api/auth/me returns invalid payload (%s)",
    async (_label, payload) => {
      const event = createMockEvent({
        url: new URL("http://localhost/dashboard"),
        request: { method: "POST" },
        cookies: {
          get: vi.fn((name) =>
            name === "authToken" ? "valid-token" : undefined,
          ),
          delete: vi.fn(),
        },
      });
      const resolve = vi.fn();

      vi.mocked(api.apiFetch).mockResolvedValue(payload);

      const res = await handle({ event, resolve });

      expect(res.status).toBe(503);
      expect(event.cookies.delete).not.toHaveBeenCalled();
      expect(event.locals.user).toBeNull();
      expect(event.locals.authToken).toBeNull();
      expect(event.locals.backendUnavailable).toBe(true);
    },
  );

  it("preserves auth cookies, sets no-store, and resolves public route with backendUnavailable=true during 503 outage", async () => {
    const event = createMockEvent({
      url: new URL("http://localhost/"),
      cookies: {
        get: vi.fn((name) =>
          name === "authToken" ? "valid-token" : undefined,
        ),
        delete: vi.fn(),
      },
    });
    const resolve = vi.fn().mockResolvedValue(new Response("home"));

    vi.mocked(api.apiFetch).mockRejectedValue(
      Object.assign(new Error("HTTP error! status: 503"), {
        status: 503,
        kind: "http",
      }),
    );

    const res = await handle({ event, resolve });
    expect(res).toBeInstanceOf(Response);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(event.cookies.delete).not.toHaveBeenCalled();
    expect(event.locals.user).toBeNull();
    expect(event.locals.authToken).toBeNull();
    expect(event.locals.backendUnavailable).toBe(true);
  });

  it("clears auth cookies and preserves query string in redirectTo on 403 stale session", async () => {
    const event = createMockEvent({
      url: new URL("http://localhost/appointments/edit/42?tab=1"),
      cookies: {
        get: vi.fn((name) =>
          name === "authToken" ? "revoked-token" : undefined,
        ),
        delete: vi.fn(),
      },
    });
    const resolve = vi.fn();

    vi.mocked(api.apiFetch).mockRejectedValue(
      Object.assign(new Error("Forbidden"), { status: 403, kind: "http" }),
    );

    await expect(handle({ event, resolve })).rejects.toMatchObject({
      status: 303,
      location: "/login?redirectTo=%2Fappointments%2Fedit%2F42%3Ftab%3D1",
    });

    expect(event.cookies.delete).toHaveBeenCalledWith("authToken", {
      path: "/",
    });
  });

  it("should redirect to /users/change-password if user.mustChangePassword is true on guarded route", async () => {
    const event = createMockEvent({
      url: new URL("http://localhost/dashboard"),
      cookies: {
        get: vi.fn().mockImplementation((name) => {
          if (name === "authToken") return "valid-token";
        }),
      },
    });
    const resolve = vi.fn();

    vi.mocked(api.apiFetch).mockResolvedValue({
      id: 1,
      firstName: "Carlos",
      lastName: "Rivas",
      email: "carlos@example.com",
      role: "PATIENT",
      mustChangePassword: true,
    });

    await expect(handle({ event, resolve })).rejects.toMatchObject({
      status: 303,
      location: "/users/change-password",
    });
  });

  it("should preserve pathname+search in redirectTo when user.mustChangePassword is true and URL has query string", async () => {
    const event = createMockEvent({
      url: new URL(
        "http://localhost/appointments/new?dentistId=5&date=2026-12-28&time=09:00",
      ),
      cookies: {
        get: vi.fn().mockImplementation((name) => {
          if (name === "authToken") return "valid-token";
        }),
      },
    });
    const resolve = vi.fn();

    vi.mocked(api.apiFetch).mockResolvedValue({
      id: 1,
      firstName: "Carlos",
      lastName: "Rivas",
      email: "carlos@example.com",
      role: "PATIENT",
      mustChangePassword: true,
    });

    await expect(handle({ event, resolve })).rejects.toMatchObject({
      status: 303,
      location:
        "/users/change-password?redirectTo=%2Fappointments%2Fnew%3FdentistId%3D5%26date%3D2026-12-28%26time%3D09%3A00",
    });
  });

  it("should not append redirectTo on mustChangePassword when pathname+search is rejected by sanitizeRedirectTarget", async () => {
    const event = createMockEvent({
      url: new URL("http://localhost/login?redirectTo=foo"),
      cookies: {
        get: vi.fn().mockImplementation((name) => {
          if (name === "authToken") return "valid-token";
        }),
      },
    });
    const resolve = vi.fn();

    vi.mocked(api.apiFetch).mockResolvedValue({
      id: 1,
      role: "PATIENT",
      mustChangePassword: true,
    });

    await expect(handle({ event, resolve })).rejects.toMatchObject({
      status: 303,
      location: "/users/change-password",
    });
  });

  it("should not HTML-redirect /api/* requests when user.mustChangePassword is true", async () => {
    const event = createMockEvent({
      url: new URL(
        "http://localhost/api/appointments/availability?dentistId=5&date=2026-12-28",
      ),
      cookies: {
        get: vi.fn().mockImplementation((name) => {
          if (name === "authToken") return "valid-token";
        }),
      },
    });
    const resolve = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({}), { status: 403 }));

    vi.mocked(api.apiFetch).mockResolvedValue({
      id: 1,
      role: "PATIENT",
      mustChangePassword: true,
    });

    const result = await handle({ event, resolve });
    expect(resolve).toHaveBeenCalledOnce();
    expect(result.status).toBe(403);
  });

  it("should not redirect if user.mustChangePassword is true but route is already /users/change-password", async () => {
    const event = createMockEvent({
      url: new URL("http://localhost/users/change-password"),
      cookies: {
        get: vi.fn().mockImplementation((name) => {
          if (name === "authToken") return "valid-token";
        }),
      },
    });
    const resolve = vi.fn().mockResolvedValue("change password page");

    vi.mocked(api.apiFetch).mockResolvedValue({
      id: 1,
      firstName: "Carlos",
      lastName: "Rivas",
      email: "carlos@example.com",
      role: "PATIENT",
      mustChangePassword: true,
    });

    const result = await handle({ event, resolve });
    expect(result).toBe("change password page");
  });

  it("should attach security headers to Response objects, no-store on authenticated routes, and HSTS on HTTPS", async () => {
    const publicEvent = createMockEvent({
      url: new URL("http://localhost/login"),
      cookies: { get: vi.fn().mockReturnValue(undefined) },
    });
    const publicResolve = vi.fn().mockResolvedValue(new Response("ok"));
    const publicRes = await handle({
      event: publicEvent,
      resolve: publicResolve,
    });

    expect(publicRes.headers.get("x-frame-options")).toBe("DENY");
    expect(publicRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(publicRes.headers.get("referrer-policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(publicRes.headers.get("permissions-policy")).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
    expect(publicRes.headers.get("strict-transport-security")).toBeNull();
    expect(publicRes.headers.get("cache-control")).toBeNull();

    const authEvent = createMockEvent({
      url: new URL("https://clinic.example.test/dashboard"),
      cookies: {
        get: vi.fn((name) =>
          name === "authToken" ? "valid-token" : undefined,
        ),
      },
    });
    vi.mocked(api.apiFetch).mockResolvedValue({
      id: 1,
      role: "ADMIN",
      mustChangePassword: false,
    });
    const authResolve = vi.fn().mockResolvedValue(new Response("dashboard"));
    const authRes = await handle({ event: authEvent, resolve: authResolve });

    expect(authRes.headers.get("cache-control")).toBe("private, no-store");
    expect(authRes.headers.get("strict-transport-security")).toBe(
      "max-age=31536000; includeSubDomains",
    );
  });
});

describe("hooks: reception routes", () => {
  beforeEach(() => vi.resetAllMocks());

  /** @param {string} path @param {boolean} [withToken] */
  function eventFor(path, withToken = true) {
    return createMockEvent({
      url: new URL(`http://localhost${path}`),
      cookies: {
        get: vi.fn((name) =>
          withToken && name === "authToken" ? "valid-token" : undefined,
        ),
      },
    });
  }

  it.each([
    "/reception",
    "/receptionists",
    "/receptionists/add",
    "/treatments",
    "/treatments/add",
  ])("guards %s against visitors", async (path) => {
    await expect(
      handle({ event: eventFor(path, false), resolve: vi.fn() }),
    ).rejects.toMatchObject({
      status: 303,
      location: `/login?redirectTo=${encodeURIComponent(path)}`,
    });
  });

  it("forces the password change on a receptionist's first visit", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue({
      id: 5,
      role: "RECEPTIONIST",
      mustChangePassword: true,
    });
    await expect(
      handle({ event: eventFor("/reception"), resolve: vi.fn() }),
    ).rejects.toMatchObject({
      status: 303,
      location: "/users/change-password",
    });
  });
});
