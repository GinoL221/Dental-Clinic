import { describe, it, expect, vi, beforeEach } from "vitest";
import { actions } from "./+page.server.js";
import * as api from "../../lib/api.js";
import { createMockEvent } from "../../test/mockFactory.js";

vi.mock("../../lib/api.js", async (importOriginal) => {
  const actual = /** @type {typeof import('../../lib/api.js')} */ (
    await importOriginal()
  );
  return { ...actual, apiFetch: vi.fn() };
});

const ADMIN = { user: { id: 1, role: "ADMIN" }, authToken: "tok" };

/** @param {any} locals @param {string} [id] */
function event(locals, id = "7") {
  const data = new FormData();
  data.set("id", id);
  return createMockEvent({
    locals,
    request: { formData: vi.fn().mockResolvedValue(data) },
  });
}

describe("Patient temporary password action (S7)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("redirects unauthenticated requests", async () => {
    await expect(actions.resetPassword(event({}))).rejects.toMatchObject({
      status: 303,
      location: "/login",
    });
  });

  it.each(["DENTIST", "PATIENT", "RECEPTIONIST", "OTHER"])(
    "rejects %s before calling the backend",
    async (role) => {
      await expect(
        actions.resetPassword(event({ user: { role }, authToken: "tok" })),
      ).rejects.toMatchObject({ status: 403 });
      expect(api.apiFetch).not.toHaveBeenCalled();
    },
  );

  it.each(["", "abc", "7/../1"])("rejects invalid id %j", async (id) => {
    expect(await actions.resetPassword(event(ADMIN, id))).toMatchObject({
      success: false,
    });
    expect(api.apiFetch).not.toHaveBeenCalled();
  });

  it("posts without a body and returns the one-time credential", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue({
      id: 7,
      firstName: "Ana",
      lastName: "Ruiz",
      email: "a@x.test",
      temporaryPassword: "Temp-abc",
    });
    expect(await actions.resetPassword(event(ADMIN))).toEqual({
      reset: true,
      resetId: "7",
      temporaryPassword: "Temp-abc",
      personName: "Ana Ruiz",
      personEmail: "a@x.test",
    });
    expect(api.apiFetch).toHaveBeenCalledWith(
      "/api/patients/7/temporary-password",
      { method: "POST", headers: { Authorization: "Bearer tok" } },
    );
  });

  it.each([
    ["network failure", () => Promise.reject(new TypeError("fetch failed"))],
    [
      "server failure",
      () => Promise.reject(Object.assign(new Error("x"), { status: 500 })),
    ],
    ["empty response", () => Promise.resolve(null)],
    ["missing password", () => Promise.resolve({ id: 7 })],
    [
      "wrong patient",
      () => Promise.resolve({ id: 8, temporaryPassword: "Temp-abc" }),
    ],
    [
      "invalid password",
      () => Promise.resolve({ id: 7, temporaryPassword: {} }),
    ],
  ])("reports an uncertain result on %s", async (_name, reply) => {
    vi.mocked(api.apiFetch).mockImplementation(reply);
    const result = /** @type {any} */ (
      await actions.resetPassword(event(ADMIN))
    );
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/No pudimos confirmar/);
    expect(result.error).toMatch(/generar otra sin problema/);
  });

  it.each([403, 404, 409])(
    "surfaces the backend rejection for %i",
    async (status) => {
      vi.mocked(api.apiFetch).mockRejectedValue(
        Object.assign(new Error("Mensaje del servidor"), {
          kind: "http",
          status,
        }),
      );
      expect(await actions.resetPassword(event(ADMIN))).toEqual({
        success: false,
        error: "Mensaje del servidor",
      });
    },
  );
});
