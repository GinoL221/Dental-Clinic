import { describe, it, expect, vi, beforeEach } from "vitest";
import { actions } from "./+page.server.js";
import * as api from "../../../lib/api.js";
import { createMockEvent } from "../../../test/mockFactory.js";

vi.mock("../../../lib/api.js", async (importOriginal) => {
  const actual = /** @type {typeof import('../../../lib/api.js')} */ (
    await importOriginal()
  );
  return { ...actual, apiFetch: vi.fn() };
});

const DEMO = {
  demoMode: true,
  demoResetEnabled: true,
  appointmentReasons: ["Control de rutina"],
};
const CREATED = {
  token: "jwt-demo",
  role: "PATIENT",
  email: "demo-1@example.invalid",
  password: "generated-pass",
};

/**
 * @param {() => Promise<any>} answer
 * @param {any} [config]
 */
function mockBackend(answer, config = DEMO) {
  vi.mocked(api.apiFetch).mockImplementation((endpoint) =>
    endpoint === "/api/auth/demo-config" ? Promise.resolve(config) : answer(),
  );
}

/** @param {Record<string, string>} [fields] @param {any} [locals] */
function demoEvent(fields = { demo: "1" }, locals = {}) {
  const setHeaders = vi.fn();
  const event = createMockEvent({
    locals,
    url: new URL("https://clinic.test/users/register"),
    request: {
      formData: vi.fn().mockResolvedValue(new URLSearchParams(fields)),
    },
  });
  return Object.assign(event, { setHeaders });
}

function registerCalls() {
  return vi
    .mocked(api.apiFetch)
    .mock.calls.filter(([endpoint]) => endpoint !== "/api/auth/demo-config");
}

describe("Demo registration action", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockBackend(() => Promise.resolve(CREATED));
  });

  it("sends no visitor data, sets the session cookies and returns no token", async () => {
    const event = demoEvent({
      demo: "1",
      firstName: "Real",
      email: "real@person.test",
      password: "real-secret",
      redirectTo: "/appointments/add?date=2027-01-04&fromCover=1",
    });
    const result = await actions.default(event);

    expect(registerCalls()).toEqual([
      [
        "/api/auth/register/demo",
        { method: "POST", headers: { "Content-Type": "application/json" } },
      ],
    ]);
    const options = {
      path: "/",
      httpOnly: true,
      maxAge: 36000,
      sameSite: "lax",
      secure: true,
    };
    expect(vi.mocked(event.cookies.set).mock.calls).toEqual([
      ["authToken", "jwt-demo", options],
      ["userRole", "PATIENT", options],
      ["userEmail", "demo-1@example.invalid", options],
    ]);
    expect(event.setHeaders).toHaveBeenCalledWith({
      "cache-control": "private, no-store",
    });
    expect(result).toEqual({
      success: true,
      demoAccount: {
        email: "demo-1@example.invalid",
        password: "generated-pass",
      },
      continueTo: "/appointments/add?date=2027-01-04&fromCover=1",
    });
    expect(JSON.stringify(result)).not.toContain("jwt-demo");
  });

  it.each(["/dashboard", "https://evil.example/x", "/patients"])(
    "does not continue to %s",
    async (redirectTo) => {
      const result = /** @type {any} */ (
        await actions.default(demoEvent({ demo: "1", redirectTo }))
      );
      expect(result.continueTo).toBe("/");
    },
  );

  it("does not create a second account for an authenticated re-submission", async () => {
    await expect(
      actions.default(demoEvent({ demo: "1" }, { user: { role: "PATIENT" } })),
    ).rejects.toMatchObject({ status: 303, location: "/" });
    expect(registerCalls()).toEqual([]);
  });

  it.each([
    ["missing token", { ...CREATED, token: "" }],
    ["unexpected role", { ...CREATED, role: "ADMIN" }],
    ["missing password", { ...CREATED, password: undefined }],
    ["empty body", null],
  ])("rejects a response with %s without cookies", async (_label, body) => {
    mockBackend(() => Promise.resolve(body));
    const event = demoEvent();
    const result = /** @type {any} */ (await actions.default(event));

    expect(result.success).toBe(false);
    expect(result.errors.general.msg).toMatch(/No pudimos confirmar/);
    expect(event.cookies.set).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain("jwt-demo");
  });

  it("reports an uncertain write once, without retrying", async () => {
    mockBackend(() =>
      Promise.reject(Object.assign(new Error("timeout"), { kind: "timeout" })),
    );
    const result = /** @type {any} */ (await actions.default(demoEvent()));

    expect(result.errors.general.msg).toMatch(/No pudimos confirmar/);
    expect(registerCalls()).toHaveLength(1);
  });

  it("keeps the backend message on a rate limit", async () => {
    mockBackend(() =>
      Promise.reject(
        Object.assign(new Error("Demasiadas solicitudes."), { status: 429 }),
      ),
    );
    const result = /** @type {any} */ (await actions.default(demoEvent()));
    expect(result.errors.general.msg).toBe("Demasiadas solicitudes.");
  });

  it("registers nothing when the configuration is unknown", async () => {
    mockBackend(() => Promise.resolve(CREATED), null);
    const result = /** @type {any} */ (await actions.default(demoEvent()));

    expect(result.success).toBe(false);
    expect(result.errors.general.msg).toMatch(/No pudimos comprobar/);
    expect(registerCalls()).toEqual([]);
  });

  it("does not post an empty normal registration once demo mode is off", async () => {
    mockBackend(() => Promise.resolve(CREATED), {
      demoMode: false,
      demoResetEnabled: false,
      appointmentReasons: [],
    });
    const result = /** @type {any} */ (await actions.default(demoEvent()));

    expect(result.errors.general.msg).toMatch(/modo demo ya no está/);
    expect(registerCalls()).toEqual([]);
  });
});
