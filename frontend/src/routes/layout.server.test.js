import { describe, it, expect, vi, beforeEach } from "vitest";
import { load } from "./+layout.server.js";
import { createMockEvent } from "../test/mockFactory.js";
import * as api from "../lib/api.js";

vi.mock("../lib/api.js", () => ({ apiFetch: vi.fn() }));

describe("Layout Server Loader", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("should return user from event.locals", async () => {
    const event = createMockEvent({
      locals: {
        user: {
          id: 1,
          email: "admin@clinic.com",
          role: "ADMIN",
        },
      },
    });
    const result = await load(event);
    expect(result).toEqual({
      user: {
        id: 1,
        email: "admin@clinic.com",
        role: "ADMIN",
      },
      demo: null,
    });
  });

  it("should return null user if not authenticated", async () => {
    const event = createMockEvent({
      locals: {},
    });
    const result = await load(event);
    expect(result).toEqual({ user: undefined, demo: null });
  });

  it("should exclude the private authToken from returned PageData", async () => {
    const event = createMockEvent({
      locals: {
        user: {
          id: 1,
          firstName: "Admin",
          lastName: "User",
          email: "admin@clinic.com",
          role: "ADMIN",
        },
        authToken: "secret-jwt-token",
      },
    });
    const result = await load(event);
    expect(result).toEqual({
      user: {
        id: 1,
        firstName: "Admin",
        lastName: "User",
        email: "admin@clinic.com",
        role: "ADMIN",
      },
      demo: null,
    });
    expect(result).not.toHaveProperty("authToken");
    expect(JSON.stringify(result)).not.toContain("secret-jwt-token");
  });

  it("should expose backendUnavailable when session verification hit an outage", async () => {
    const event = createMockEvent({
      locals: {
        user: null,
        authToken: null,
        backendUnavailable: true,
      },
    });
    const result = await load(event);
    expect(result).toEqual({
      user: null,
      backendUnavailable: true,
      demo: null,
    });
    expect(api.apiFetch).not.toHaveBeenCalled();
  });

  it("exposes the backend demo configuration, fetched once per request", async () => {
    const config = {
      demoMode: true,
      demoResetEnabled: false,
      appointmentReasons: ["Control de rutina"],
    };
    vi.mocked(api.apiFetch).mockResolvedValue(config);
    const event = createMockEvent({ locals: {} });

    expect(/** @type {any} */ (await load(event)).demo).toEqual(config);
    expect(/** @type {any} */ (await load(event)).demo).toEqual(config);
    expect(api.apiFetch).toHaveBeenCalledTimes(1);
    expect(api.apiFetch).toHaveBeenCalledWith("/api/auth/demo-config", {
      timeoutMs: 3000,
    });
  });

  it.each([
    ["an error", () => Promise.reject(new Error("down"))],
    ["an HTML page", () => Promise.resolve("<html></html>")],
    ["a partial payload", () => Promise.resolve({ demoMode: true })],
  ])("reports an unknown configuration on %s", async (_label, answer) => {
    vi.mocked(api.apiFetch).mockImplementation(answer);
    const result = await load(createMockEvent({ locals: {} }));
    expect(/** @type {any} */ (result).demo).toBeNull();
  });
});
