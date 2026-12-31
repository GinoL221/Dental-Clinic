import { describe, it, expect, vi, beforeEach } from "vitest";
import { load, actions } from "./+page.server.js";
import * as api from "#lib/api.js";
import { createMockEvent } from "../../test/mockFactory.js";

vi.mock("#lib/api.js", async (importOriginal) => {
  const actual = /** @type {typeof import('#lib/api.js')} */ (
    await importOriginal()
  );
  return { ...actual, apiFetch: vi.fn() };
});

const ADMIN = { user: { id: 1, role: "ADMIN" }, authToken: "tok" };

describe("Receptionists list loader", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("redirects a visitor to login preserving the destination", async () => {
    const url = new URL("http://localhost/receptionists");
    await expect(
      load(createMockEvent({ locals: {}, url })),
    ).rejects.toMatchObject({
      status: 303,
      location: "/login?redirectTo=%2Freceptionists",
    });
  });

  it.each(["DENTIST", "PATIENT", "RECEPTIONIST", "OTHER"])(
    "answers 403 to %s before any backend call",
    async (role) => {
      const locals = { user: { id: 2, role }, authToken: "tok" };
      await expect(load(createMockEvent({ locals }))).rejects.toMatchObject({
        status: 403,
      });
      expect(api.apiFetch).not.toHaveBeenCalled();
    },
  );

  it("returns the accounts for ADMIN", async () => {
    const rows = [
      { id: 7, firstName: "Ana", lastName: "Ruiz", email: "a@x.test" },
    ];
    vi.mocked(api.apiFetch).mockResolvedValue(rows);
    expect(await load(createMockEvent({ locals: ADMIN }))).toEqual({
      receptionists: rows,
      user: ADMIN.user,
    });
    expect(api.apiFetch).toHaveBeenCalledWith("/api/receptionists", {
      headers: { Authorization: "Bearer tok" },
    });
  });

  it.each([
    ["a failed request", () => Promise.reject(new Error("fetch failed"))],
    ["an unexpected body", () => Promise.resolve("<html></html>")],
  ])("reports %s instead of an empty list", async (_name, reply) => {
    vi.mocked(api.apiFetch).mockImplementation(reply);
    expect(await load(createMockEvent({ locals: ADMIN }))).toEqual({
      receptionists: [],
      user: ADMIN.user,
      error: "Error al cargar las cuentas de recepción",
    });
  });

  it("logs status and error class on a failed load, never token or data", async () => {
    vi.mocked(api.apiFetch).mockRejectedValue(
      Object.assign(new TypeError("token tok a@x.test"), {
        kind: "http",
        status: 500,
      }),
    );
    await load(createMockEvent({ locals: ADMIN }));
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      "Receptionists list load failed",
      { status: 500, kind: "http", name: "TypeError" },
    );
  });

  it("logs an unexpected body without printing it", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue("<html>a@x.test</html>");
    await load(createMockEvent({ locals: ADMIN }));
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      "Receptionists list load failed",
      { status: undefined, kind: "unexpected-body", name: undefined },
    );
  });
});

/** @param {any} locals @param {string} [id] */
function resetEvent(locals, id = "7") {
  const data = new FormData();
  data.set("id", id);
  return createMockEvent({
    locals,
    request: { formData: vi.fn().mockResolvedValue(data) },
  });
}

describe("Receptionist password reset action", () => {
  beforeEach(() => vi.resetAllMocks());

  it("redirects a visitor to login", async () => {
    await expect(actions.resetPassword(resetEvent({}))).rejects.toMatchObject({
      status: 303,
      location: "/login",
    });
  });

  it.each(["DENTIST", "PATIENT", "RECEPTIONIST", "OTHER"])(
    "answers 403 to %s before any backend call",
    async (role) => {
      const locals = { user: { id: 2, role }, authToken: "tok" };
      await expect(
        actions.resetPassword(resetEvent(locals)),
      ).rejects.toMatchObject({ status: 403 });
      expect(api.apiFetch).not.toHaveBeenCalled();
    },
  );

  it.each(["", "7/../1", "abc"])(
    "rejects the id %j without calling the backend",
    async (id) => {
      const result = /** @type {any} */ (
        await actions.resetPassword(resetEvent(ADMIN, id))
      );
      expect(result.success).toBe(false);
      expect(api.apiFetch).not.toHaveBeenCalled();
    },
  );

  it("posts without a body and returns the password with the person", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue({
      id: 7,
      firstName: "Ana",
      lastName: "Ruiz",
      email: "a@x.test",
      temporaryPassword: "Temp-abc",
    });
    expect(await actions.resetPassword(resetEvent(ADMIN))).toEqual({
      reset: true,
      resetId: "7",
      temporaryPassword: "Temp-abc",
      personName: "Ana Ruiz",
      personEmail: "a@x.test",
    });
    expect(api.apiFetch).toHaveBeenCalledWith(
      "/api/receptionists/7/temporary-password",
      { method: "POST", headers: { Authorization: "Bearer tok" } },
    );
  });

  it.each([
    ["a lost connection", () => Promise.reject(new TypeError("fetch failed"))],
    [
      "a 500",
      () => Promise.reject(Object.assign(new Error("x"), { status: 500 })),
    ],
    ["a 2xx without password", () => Promise.resolve({ id: 7 })],
    [
      "a malformed password",
      () => Promise.resolve({ id: 7, temporaryPassword: {} }),
    ],
    [
      "a reply for another account",
      () => Promise.resolve({ id: 8, temporaryPassword: "Temp-abc" }),
    ],
    ["an empty 2xx", () => Promise.resolve(null)],
  ])("says it could not be confirmed after %s", async (_name, reply) => {
    vi.mocked(api.apiFetch).mockImplementation(reply);
    const result = /** @type {any} */ (
      await actions.resetPassword(resetEvent(ADMIN))
    );
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/No pudimos confirmar/);
    expect(result.error).toMatch(/generar otra sin problema/);
  });

  it.each([404, 409])("shows the backend message on a %i", async (status) => {
    vi.mocked(api.apiFetch).mockRejectedValue(
      Object.assign(new Error("Mensaje del servidor"), {
        kind: "http",
        status,
      }),
    );
    expect(await actions.resetPassword(resetEvent(ADMIN))).toEqual({
      success: false,
      error: "Mensaje del servidor",
    });
  });
});
