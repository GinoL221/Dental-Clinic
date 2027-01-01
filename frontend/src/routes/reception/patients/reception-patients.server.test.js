import { describe, it, expect, vi, beforeEach } from "vitest";
import * as search from "./+page.server.js";
import * as identify from "./identify/+page.server.js";
import * as add from "./add/+page.server.js";
import * as api from "#lib/api.js";
import { createMockEvent } from "../../../test/mockFactory.js";

vi.mock("#lib/api.js", async (importOriginal) => {
  const actual = /** @type {typeof import('#lib/api.js')} */ (
    await importOriginal()
  );
  return { ...actual, apiFetch: vi.fn() };
});

const DESK = { user: { id: 20, role: "RECEPTIONIST" }, authToken: "tok" };

/** @param {Record<string, string>} fields @param {any} [locals] */
function post(fields, locals = DESK) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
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

const sentBody = () =>
  JSON.parse(
    /** @type {string} */ (vi.mocked(api.apiFetch).mock.calls[0][1]?.body),
  );

const IDENTITY = {
  firstName: "Juan",
  lastName: "Pérez",
  cardIdentity: "12.345.678",
  email: "juan@x.test",
};
const NEW_PATIENT = {
  ...IDENTITY,
  phone: " 11 5555-0001 ",
  street: "",
  number: "",
  location: "",
  province: "",
};

const PAGES = /** @type {[string, any, Record<string, string>][]} */ ([
  ["search", search, { cardIdentity: "12345678" }],
  ["identify", identify, IDENTITY],
  ["add", add, NEW_PATIENT],
]);

beforeEach(() => vi.resetAllMocks());

describe.each(PAGES)("Guard of the %s page", (_name, page, fields) => {
  it.each(["RECEPTIONIST", "ADMIN"])("opens for %s", async (role) => {
    const locals = { user: { id: 1, role }, authToken: "tok" };
    expect(await page.load(createMockEvent({ locals }))).toEqual({});
  });

  it.each(["DENTIST", "PATIENT", "OTHER"])(
    "answers 403 to %s on load and action before any backend call",
    async (role) => {
      const locals = { user: { id: 1, role }, authToken: "tok" };
      await expect(
        page.load(createMockEvent({ locals })),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        page.actions.default(post(fields, locals)),
      ).rejects.toMatchObject({ status: 403 });
      expect(api.apiFetch).not.toHaveBeenCalled();
    },
  );

  it("sends a visitor to login before any backend call", async () => {
    await expect(page.load(createMockEvent())).rejects.toMatchObject({
      status: 303,
    });
    await expect(page.actions.default(post(fields, {}))).rejects.toMatchObject({
      status: 303,
      location: "/login",
    });
    expect(api.apiFetch).not.toHaveBeenCalled();
  });
});

describe("Search action", () => {
  const run = (/** @type {Record<string, string>} */ fields) =>
    search.actions.default(post(fields));

  it("posts the DNI in the body and returns only what the list shows", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue({
      results: [
        {
          id: 1,
          firstName: "Juan",
          lastName: "Pérez",
          maskedCardIdentity: "****5678",
          phoneMissing: true,
          email: "leak@x.test",
        },
      ],
      hasMore: true,
    });
    const result = await run({ cardIdentity: "12.345.678" });
    expect(api.apiFetch).toHaveBeenCalledWith(
      "/api/reception/patients/search",
      expect.objectContaining({ method: "POST" }),
    );
    expect(sentBody()).toEqual({ cardIdentity: 12345678 });
    expect(result).toEqual({
      searched: true,
      results: [
        {
          id: 1,
          firstName: "Juan",
          lastName: "Pérez",
          maskedCardIdentity: "****5678",
          phoneMissing: true,
        },
      ],
      hasMore: true,
      oldData: { cardIdentity: "12.345.678" },
    });
  });

  it("posts first and last name when searching by name", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue({ results: [], hasMore: false });
    const result = await run({ firstName: " Ju ", lastName: "Pé" });
    expect(sentBody()).toEqual({ firstName: "Ju", lastName: "Pé" });
    expect(result).toMatchObject({ searched: true, results: [] });
  });

  it.each([
    [{ cardIdentity: "" }],
    [{ cardIdentity: "12a" }],
    [{ cardIdentity: "99999999999" }],
    [{ firstName: "J", lastName: "Pérez" }],
    [{ firstName: "Juan", lastName: "" }],
  ])("rejects %o as an invalid search without calling", async (fields) => {
    expect(await run(fields)).toMatchObject({
      success: false,
      invalid: true,
      error:
        "Buscá por DNI, o por nombre y apellido con al menos 2 caracteres cada uno",
      oldData: fields,
    });
    expect(api.apiFetch).not.toHaveBeenCalled();
  });

  it("reports a backend 400 as an invalid search", async () => {
    vi.mocked(api.apiFetch).mockRejectedValue(
      httpError(400, { message: "Buscá por DNI" }),
    );
    expect(await run({ cardIdentity: "1" })).toMatchObject({
      success: false,
      invalid: true,
      error: "Buscá por DNI",
    });
  });

  it.each([
    ["a 500", () => Promise.reject(httpError(500))],
    ["a lost response", () => Promise.reject(new TypeError("fetch failed"))],
    ["a malformed 2xx", () => Promise.resolve("<html>")],
  ])(
    "reports %s as a failed request, not as no results",
    async (_n, answer) => {
      vi.mocked(api.apiFetch).mockImplementation(answer);
      const result = /** @type {any} */ (await run({ cardIdentity: "1" }));
      expect(result).toMatchObject({ success: false });
      expect(result.invalid).toBeUndefined();
      expect(result.results).toBeUndefined();
      expect(result.error).toMatch(/No pudimos hacer la búsqueda/);
    },
  );
});

describe("Identify action", () => {
  const run = (fields = IDENTITY) => identify.actions.default(post(fields));

  it("returns name, masked DNI and phone, never the email", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue({
      id: 1,
      firstName: "Juan",
      lastName: "Pérez",
      maskedCardIdentity: "****5678",
      phone: null,
    });
    expect(await run()).toEqual({
      identified: true,
      patient: {
        id: 1,
        firstName: "Juan",
        lastName: "Pérez",
        maskedCardIdentity: "****5678",
        phone: null,
      },
    });
    expect(api.apiFetch).toHaveBeenCalledWith(
      "/api/reception/patients/identify",
      expect.objectContaining({ method: "POST" }),
    );
    expect(sentBody()).toEqual({ ...IDENTITY, cardIdentity: 12345678 });
  });

  it("answers any mismatch with the single generic message", async () => {
    vi.mocked(api.apiFetch).mockRejectedValue(httpError(404));
    expect(await run()).toEqual({
      success: false,
      mismatch: true,
      error: "No pudimos confirmar la identidad con esos datos",
      oldData: IDENTITY,
    });
  });

  it("keeps typed data on field errors", async () => {
    const fieldErrors = { email: "El email es requerido" };
    vi.mocked(api.apiFetch).mockRejectedValue(httpError(400, { fieldErrors }));
    expect(await run()).toEqual({
      success: false,
      fieldErrors,
      oldData: IDENTITY,
    });
  });

  it("rejects a DNI that is not a number without calling", async () => {
    expect(await run({ ...IDENTITY, cardIdentity: "abc" })).toMatchObject({
      success: false,
      fieldErrors: { cardIdentity: "El DNI debe ser un número positivo" },
    });
    expect(api.apiFetch).not.toHaveBeenCalled();
  });

  it.each([
    ["a 503", () => Promise.reject(httpError(503))],
    ["a malformed 2xx", () => Promise.resolve({ ok: true })],
  ])("does not call %s a mismatch or a confirmation", async (_name, answer) => {
    vi.mocked(api.apiFetch).mockImplementation(answer);
    const result = /** @type {any} */ (await run());
    expect(result.identified).toBeUndefined();
    expect(result.mismatch).toBeUndefined();
    expect(result.error).toMatch(/No pudimos verificar la identidad/);
  });
});

describe.each([
  ["search", search, { cardIdentity: "12345678" }],
  ["identify", identify, IDENTITY],
])("Attempt limit on %s", (_name, page, fields) => {
  it.each([
    ["1800", "Esperá 30 minutos"],
    ["30", "Esperá 1 minuto "],
    [null, "Esperá un rato"],
  ])(
    "asks to wait (Retry-After %s) and keeps typed data",
    async (header, wait) => {
      const headers = new Headers(header ? { "retry-after": header } : {});
      vi.mocked(api.apiFetch).mockRejectedValue(
        httpError(429, { response: { headers } }),
      );
      const result = /** @type {any} */ (
        await page.actions.default(post(fields))
      );
      expect(result).toEqual({
        success: false,
        throttled: true,
        error: `Hiciste demasiados intentos. ${wait.trim()} antes de volver a intentar.`,
        oldData: fields,
      });
    },
  );
});

describe("Registration action", () => {
  const run = (fields = NEW_PATIENT) => add.actions.default(post(fields));
  const created = {
    id: 9,
    firstName: "Juan",
    lastName: "Pérez",
    email: "juan@x.test",
    maskedCardIdentity: "****5678",
    temporaryPassword: "Temp-abc",
  };

  it("posts only what reception types and returns the password once", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue(created);
    expect(await run()).toEqual({
      created: true,
      temporaryPassword: "Temp-abc",
      createdEmail: "juan@x.test",
      createdName: "Juan Pérez",
    });
    expect(api.apiFetch).toHaveBeenCalledWith(
      "/api/reception/patients",
      expect.objectContaining({ method: "POST" }),
    );
    expect(sentBody()).toEqual({
      ...IDENTITY,
      cardIdentity: 12345678,
      phone: "11 5555-0001",
    });
  });

  it("sends the address when any of its fields is filled", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue(created);
    await run({ ...NEW_PATIENT, street: "Mitre" });
    expect(sentBody().address).toEqual({
      street: "Mitre",
      number: null,
      location: "",
      province: "",
    });
  });

  it("sends a taken DNI or email to administration", async () => {
    vi.mocked(api.apiFetch).mockRejectedValue(httpError(409));
    expect(await run()).toEqual({
      success: false,
      error:
        "No se puede completar el alta con estos datos. Derivá a administración",
      oldData: NEW_PATIENT,
    });
  });

  it("passes field errors and keeps typed data", async () => {
    const fieldErrors = {
      phone: "Ingresá un teléfono válido, con código de área",
    };
    vi.mocked(api.apiFetch).mockRejectedValue(httpError(400, { fieldErrors }));
    expect(await run()).toEqual({
      success: false,
      fieldErrors,
      oldData: NEW_PATIENT,
    });
  });

  it.each([
    ["a lost response", () => Promise.reject(new TypeError("fetch failed"))],
    ["a 500", () => Promise.reject(httpError(500))],
    ["a 2xx without password", () => Promise.resolve({ id: 9 })],
    ["a non-JSON 2xx", () => Promise.resolve("<html>")],
  ])("claims neither success nor failure after %s", async (_name, answer) => {
    vi.mocked(api.apiFetch).mockImplementation(answer);
    const result = /** @type {any} */ (await run());
    expect(result.created).toBeUndefined();
    expect(result).toMatchObject({
      success: false,
      uncertain: true,
      oldData: NEW_PATIENT,
    });
    expect(result.error).toMatch(/No pudimos confirmar/);
    expect(result.error).toMatch(/buscá el DNI/);
  });
});
