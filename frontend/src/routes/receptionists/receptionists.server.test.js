import { describe, it, expect, vi, beforeEach } from "vitest";
import { load } from "./+page.server.js";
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
  beforeEach(() => vi.resetAllMocks());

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
});
