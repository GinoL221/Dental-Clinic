import { describe, it, expect, vi, beforeEach } from "vitest";
import { load, actions } from "./+page.server.js";
import * as api from "#lib/api.js";
import { createMockEvent } from "../../../test/mockFactory.js";

vi.mock("#lib/api.js", async (importOriginal) => {
  const actual = /** @type {typeof import('#lib/api.js')} */ (
    await importOriginal()
  );
  return { ...actual, apiFetch: vi.fn() };
});

const ADMIN = { user: { id: 1, role: "ADMIN" }, authToken: "tok" };
const FIELDS = {
  firstName: "Ana",
  lastName: "Ruiz",
  email: "ana@x.test",
};

/** @param {any} locals */
function postEvent(locals) {
  const data = new FormData();
  for (const [key, value] of Object.entries(FIELDS)) data.set(key, value);
  // Never forwarded: the API generates the password.
  data.set("password", "chosen-by-hand");
  return createMockEvent({
    locals,
    request: { formData: vi.fn().mockResolvedValue(data) },
  });
}

/** @param {number} status @param {Record<string, any>} [extra] */
function httpError(status, extra = {}) {
  return Object.assign(new Error(extra.message ?? "x"), {
    kind: "http",
    status,
    ...extra,
  });
}

describe("Receptionist add", () => {
  beforeEach(() => vi.resetAllMocks());

  it.each(["DENTIST", "PATIENT", "RECEPTIONIST", "OTHER"])(
    "answers 403 to %s from loader and action without calling the backend",
    async (role) => {
      const locals = { user: { id: 2, role }, authToken: "tok" };
      await expect(load(createMockEvent({ locals }))).rejects.toMatchObject({
        status: 403,
      });
      await expect(actions.default(postEvent(locals))).rejects.toMatchObject({
        status: 403,
      });
      expect(api.apiFetch).not.toHaveBeenCalled();
    },
  );

  it("redirects a visitor to login", async () => {
    await expect(actions.default(postEvent({}))).rejects.toMatchObject({
      status: 303,
      location: "/login",
    });
  });

  it("lets ADMIN open the form", async () => {
    expect(await load(createMockEvent({ locals: ADMIN }))).toEqual({});
  });

  it("posts only the three fields and returns the temporary password once", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue({
      id: 9,
      ...FIELDS,
      temporaryPassword: "Temp-abc",
    });
    expect(await actions.default(postEvent(ADMIN))).toEqual({
      created: true,
      temporaryPassword: "Temp-abc",
      createdEmail: "ana@x.test",
      createdName: "Ana Ruiz",
    });
    const [path, options] = vi.mocked(api.apiFetch).mock.calls[0];
    expect(path).toBe("/api/receptionists");
    expect(options?.method).toBe("POST");
    expect(JSON.parse(String(options?.body))).toEqual(FIELDS);
  });

  it("exposes field errors alone on a validation 400", async () => {
    const fieldErrors = { email: "El email no es válido" };
    vi.mocked(api.apiFetch).mockRejectedValue(
      httpError(400, { fieldErrors, message: "Datos inválidos" }),
    );
    expect(await actions.default(postEvent(ADMIN))).toEqual({
      success: false,
      fieldErrors,
      oldData: FIELDS,
    });
  });

  it("shows the duplicate email message on a 409", async () => {
    vi.mocked(api.apiFetch).mockRejectedValue(
      httpError(409, { message: "El email ya está registrado" }),
    );
    expect(await actions.default(postEvent(ADMIN))).toEqual({
      success: false,
      error: "El email ya está registrado",
      oldData: FIELDS,
    });
  });

  it.each([
    ["a lost connection", () => Promise.reject(new TypeError("fetch failed"))],
    ["a 500", () => Promise.reject(httpError(500))],
    ["a receipt without password", () => Promise.resolve({ id: 9 })],
    [
      "a malformed password",
      () => Promise.resolve({ id: 9, temporaryPassword: {} }),
    ],
    ["an empty 2xx", () => Promise.resolve(null)],
  ])("does not claim nothing was saved after %s", async (_name, reply) => {
    vi.mocked(api.apiFetch).mockImplementation(reply);
    const result = /** @type {any} */ (await actions.default(postEvent(ADMIN)));
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/No pudimos confirmar si la cuenta se creó/);
    expect(result.error).toMatch(/Revisá la lista de recepción/);
    expect(result.error).toMatch(/generá una contraseña nueva desde ahí/);
    expect(result.oldData).toEqual(FIELDS);
  });
});
