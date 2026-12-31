import { describe, it, expect, vi, beforeEach } from "vitest";
import * as list from "./+page.server.js";
import * as add from "./add/+page.server.js";
import * as edit from "./edit/[id]/+page.server.js";
import * as api from "#lib/api.js";
import { createMockEvent } from "../../test/mockFactory.js";

vi.mock("#lib/api.js", async (importOriginal) => {
  const actual = /** @type {typeof import('#lib/api.js')} */ (
    await importOriginal()
  );
  return { ...actual, apiFetch: vi.fn() };
});

const ADMIN = { user: { id: 1, role: "ADMIN" }, authToken: "tok" };
const AUTH = { Authorization: "Bearer tok" };
const JSON_AUTH = { "Content-Type": "application/json", ...AUTH };

const ORTHO = { id: 3, name: "Ortodoncia" };
const CONTROL = {
  id: 5,
  name: "Control",
  specialty: ORTHO,
  durations: [30],
  directBooking: false,
  active: true,
  dentists: [{ id: 2, firstName: "María", lastName: "González" }],
};

/** @param {number} status @param {string} [message] @param {any} [extra] */
const httpError = (status, message = "x", extra = {}) =>
  Object.assign(new Error(message), { kind: "http", status, ...extra });

/** @param {Record<string, string | string[]>} values */
function formData(values) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) {
    for (const item of [value].flat()) data.append(key, item);
  }
  return data;
}

/** @param {Record<string, string | string[]>} values @param {any} [options] */
function post(values, { locals = ADMIN, id = "5" } = {}) {
  return createMockEvent({
    locals,
    params: { id },
    request: { formData: vi.fn().mockResolvedValue(formData(values)) },
  });
}

/** @param {any} [locals] */
const get = (locals = ADMIN, id = "5") =>
  createMockEvent({ locals, params: { id } });

beforeEach(() => vi.resetAllMocks());

/** @type {[string, () => unknown][]} */
const screens = [
  ["list loader", () => list.load(get({}))],
  ["add loader", () => add.load(get({}))],
  ["edit loader", () => edit.load(get({}))],
];
/** @type {[string, (locals: any) => unknown][]} */
const roleChecks = [
  ["list loader", (/** @type {any} */ l) => list.load(get(l))],
  ["add loader", (/** @type {any} */ l) => add.load(get(l))],
  ["edit loader", (/** @type {any} */ l) => edit.load(get(l))],
  [
    "add action",
    (/** @type {any} */ l) => add.actions.default(post({}, { locals: l })),
  ],
  [
    "update",
    (/** @type {any} */ l) => edit.actions.update(post({}, { locals: l })),
  ],
  [
    "enable",
    (/** @type {any} */ l) => edit.actions.enable(post({}, { locals: l })),
  ],
  [
    "disable",
    (/** @type {any} */ l) => edit.actions.disable(post({}, { locals: l })),
  ],
];

describe("Treatment screens are for administration only", () => {
  it.each(screens)("%s sends a visitor to login", async (_name, run) => {
    await expect(run()).rejects.toMatchObject({ status: 303 });
    expect(api.apiFetch).not.toHaveBeenCalled();
  });

  for (const role of ["DENTIST", "PATIENT", "RECEPTIONIST", "OTHER"]) {
    it.each(roleChecks)(
      `%s answers 403 to ${role} before any backend call`,
      async (_name, run) => {
        const locals = { user: { id: 9, role }, authToken: "tok" };
        await expect(run(locals)).rejects.toMatchObject({ status: 403 });
        expect(api.apiFetch).not.toHaveBeenCalled();
      },
    );
  }
});

describe("Treatment list loader", () => {
  it("returns the catalogue", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue([CONTROL]);
    expect(await list.load(get())).toEqual({ treatments: [CONTROL] });
    expect(api.apiFetch).toHaveBeenCalledWith("/api/treatments", {
      headers: AUTH,
    });
  });

  it.each([
    ["a lost connection", () => Promise.reject(new TypeError("fetch failed"))],
    ["a 500", () => Promise.reject(httpError(500))],
    ["an unexpected body", () => Promise.resolve("<html></html>")],
  ])("never shows an empty catalogue after %s", async (_name, reply) => {
    vi.mocked(api.apiFetch).mockImplementation(reply);
    await expect(list.load(get())).rejects.toMatchObject({ status: 503 });
  });
});

describe("New treatment", () => {
  const VALUES = {
    name: "Carillas",
    specialtyId: "3",
    durations: ["60", "90"],
  };
  const TYPED = {
    name: "Carillas",
    specialtyId: "3",
    durations: [60, 90],
    directBooking: false,
  };

  it("loads the specialties to choose from", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue([ORTHO]);
    expect(await add.load(get())).toEqual({ specialties: [ORTHO] });
    expect(api.apiFetch).toHaveBeenCalledWith("/api/specialties", {
      headers: AUTH,
    });
  });

  it("answers 503 when the specialties cannot be loaded", async () => {
    vi.mocked(api.apiFetch).mockRejectedValue(new TypeError("fetch failed"));
    await expect(add.load(get())).rejects.toMatchObject({ status: 503 });
  });

  it("creates it and opens it to enable dentists", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue({ id: 8 });
    await expect(add.actions.default(post(VALUES))).rejects.toMatchObject({
      status: 303,
      location: "/treatments/edit/8?created=true",
    });
    expect(api.apiFetch).toHaveBeenCalledWith("/api/treatments", {
      method: "POST",
      headers: JSON_AUTH,
      body: JSON.stringify({
        name: "Carillas",
        specialtyId: 3,
        durations: [60, 90],
        directBooking: false,
      }),
    });
  });

  it("sends an unchosen specialty as missing", async () => {
    vi.mocked(api.apiFetch).mockRejectedValue(httpError(400, "Falta"));
    await add.actions.default(post({ name: "Carillas" }));
    const [, options] = /** @type {any} */ (
      vi.mocked(api.apiFetch).mock.calls
    )[0];
    expect(JSON.parse(options.body)).toEqual({
      name: "Carillas",
      specialtyId: null,
      durations: [],
      directBooking: false,
    });
  });

  it("shows field errors of a 400 without repeating them", async () => {
    const fieldErrors = { durations: "Indicá al menos una duración" };
    vi.mocked(api.apiFetch).mockRejectedValue(
      httpError(400, "durations: Indicá al menos una duración", {
        fieldErrors,
      }),
    );
    expect(await add.actions.default(post(VALUES))).toEqual({
      success: false,
      fieldErrors,
      oldData: TYPED,
    });
  });

  it.each([
    [400, "Una prestación con reserva directa admite una sola duración"],
    [404, "Especialidad no encontrada con id: 3"],
    [409, "Ya existe una prestación con ese nombre en la especialidad."],
  ])("shows the backend message of a %i and keeps the data", async (s, m) => {
    vi.mocked(api.apiFetch).mockRejectedValue(httpError(s, m));
    expect(await add.actions.default(post(VALUES))).toEqual({
      success: false,
      error: m,
      oldData: TYPED,
    });
  });

  it.each([
    ["a lost connection", () => Promise.reject(new TypeError("fetch failed"))],
    ["a 500", () => Promise.reject(httpError(500, "boom"))],
    ["a 2xx without id", () => Promise.resolve(null)],
  ])("claims neither outcome after %s", async (_name, reply) => {
    vi.mocked(api.apiFetch).mockImplementation(reply);
    const result = /** @type {any} */ (await add.actions.default(post(VALUES)));
    expect(result).toMatchObject({ success: false, oldData: TYPED });
    expect(result.error).toMatch(
      /No pudimos confirmar si la prestación se creó/,
    );
  });
});

/** @param {Record<string, () => unknown>} replies by URL */
function backend(replies) {
  vi.mocked(api.apiFetch).mockImplementation(async (url) => replies[url]());
}

describe("Edit treatment loader", () => {
  const holder = {
    id: 2,
    firstName: "María",
    lastName: "González",
    email: "m@x.test",
    specialties: [ORTHO],
  };
  const newcomer = {
    id: 4,
    firstName: "Nicolás",
    lastName: "Romero",
    specialties: [ORTHO],
  };
  const outsider = { id: 7, firstName: "Ana", specialties: [] };

  it("finds it in the list and offers only holders of the specialty", async () => {
    backend({
      "/api/treatments": () => [CONTROL],
      "/api/dentists": () => [newcomer, outsider, holder],
    });
    expect(await edit.load(get())).toEqual({
      treatment: CONTROL,
      dentists: [
        { id: 2, firstName: "María", lastName: "González", enabled: true },
        { id: 4, firstName: "Nicolás", lastName: "Romero", enabled: false },
      ],
      dentistsUnavailable: false,
    });
  });

  it("keeps the enabled ones when the dentists cannot be loaded", async () => {
    backend({
      "/api/treatments": () => [CONTROL],
      "/api/dentists": () => {
        throw httpError(500);
      },
    });
    expect(await edit.load(get())).toMatchObject({
      dentists: [{ id: 2, enabled: true }],
      dentistsUnavailable: true,
    });
  });

  it("answers 404 for a treatment that is not in the list", async () => {
    backend({ "/api/treatments": () => [], "/api/dentists": () => [] });
    await expect(edit.load(get())).rejects.toMatchObject({ status: 404 });
  });

  it.each(["abc", "5/../1", ""])("rejects the id %j", async (id) => {
    await expect(edit.load(get(ADMIN, id))).rejects.toMatchObject({
      status: 400,
    });
    expect(api.apiFetch).not.toHaveBeenCalled();
  });

  it("answers 503 when the catalogue cannot be loaded", async () => {
    backend({
      "/api/treatments": () => {
        throw new TypeError("fetch failed");
      },
      "/api/dentists": () => [],
    });
    await expect(edit.load(get())).rejects.toMatchObject({ status: 503 });
  });
});

describe("Edit treatment actions", () => {
  const VALUES = {
    name: "Control",
    durations: "45",
    directBooking: "on",
  };
  const TYPED = {
    name: "Control",
    durations: [45],
    directBooking: true,
    active: false,
  };

  it("saves the whole editable part, deactivation included", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue({ id: 5 });
    expect(await edit.actions.update(post(VALUES))).toEqual({
      success: true,
      saved: true,
    });
    expect(api.apiFetch).toHaveBeenCalledWith("/api/treatments/5", {
      method: "PUT",
      headers: JSON_AUTH,
      body: JSON.stringify(TYPED),
    });
  });

  it.each([
    [400, "Las duraciones permitidas son 30, 45, 60 y 90 minutos"],
    [404, "Prestación no encontrada con id: 5"],
    [409, "Ya existe una prestación con ese nombre en la especialidad."],
  ])("shows the backend message of a %i and keeps the data", async (s, m) => {
    vi.mocked(api.apiFetch).mockRejectedValue(httpError(s, m));
    expect(await edit.actions.update(post(VALUES))).toEqual({
      success: false,
      error: m,
      oldData: TYPED,
    });
  });

  it("claims neither outcome after a lost save", async () => {
    vi.mocked(api.apiFetch).mockRejectedValue(new TypeError("fetch failed"));
    const result = /** @type {any} */ (await edit.actions.update(post(VALUES)));
    expect(result).toMatchObject({ success: false, oldData: TYPED });
    expect(result.error).toMatch(/No pudimos confirmar si los cambios/);
  });

  it.each([
    ["enable", "PUT", "Odontólogo habilitado."],
    ["disable", "DELETE", "Odontólogo deshabilitado."],
  ])("%s calls the dentist link", async (action, method, message) => {
    vi.mocked(api.apiFetch).mockResolvedValue(null);
    const run = /** @type {any} */ (edit.actions)[action];
    expect(await run(post({ dentistId: "2" }))).toEqual({
      success: true,
      dentistMessage: message,
    });
    expect(api.apiFetch).toHaveBeenCalledWith("/api/treatments/5/dentists/2", {
      method,
      headers: AUTH,
    });
  });

  it.each(["enable", "disable"])(
    "%s reports conflicts as they come and uncertain results as such",
    async (action) => {
      const run = /** @type {any} */ (edit.actions)[action];
      vi.mocked(api.apiFetch).mockRejectedValue(
        httpError(409, "Asignásela antes de habilitarlo"),
      );
      expect(await run(post({ dentistId: "2" }))).toEqual({
        success: false,
        dentistError: "Asignásela antes de habilitarlo",
      });
      vi.mocked(api.apiFetch).mockRejectedValue(httpError(503));
      expect((await run(post({ dentistId: "2" }))).dentistError).toMatch(
        /No pudimos confirmar/,
      );
    },
  );

  it.each(["", "2/../3"])("rejects the dentist id %j", async (dentistId) => {
    const result = await edit.actions.enable(post({ dentistId }));
    expect(result).toMatchObject({ success: false });
    expect(api.apiFetch).not.toHaveBeenCalled();
  });

  it.each(["<html></html>", {}, null])(
    "does not claim a save the answer %j does not prove",
    async (reply) => {
      vi.mocked(api.apiFetch).mockResolvedValue(reply);
      const result = await edit.actions.update(
        post({ name: "Control", durations: "30" }),
      );
      expect(result).toMatchObject({
        success: false,
        error: expect.stringContaining("No pudimos confirmar"),
        oldData: { name: "Control" },
      });
    },
  );

  it.each(["enable", "disable"])(
    "does not claim to %s after an unexpected body",
    async (name) => {
      vi.mocked(api.apiFetch).mockResolvedValue("<html></html>");
      const result = await /** @type {any} */ (edit.actions)[name](
        post({ dentistId: "2" }),
      );
      expect(result).toEqual({
        success: false,
        dentistError: expect.stringContaining("No pudimos confirmar"),
      });
    },
  );
});
