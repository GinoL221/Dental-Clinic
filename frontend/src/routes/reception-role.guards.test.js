import { describe, it, expect, vi, beforeEach } from "vitest";
import * as api from "#lib/api.js";
import * as landing from "./+page.server.js";
import * as appointments from "./appointments/+page.server.js";
import * as appointmentAdd from "./appointments/add/+page.server.js";
import * as appointmentEdit from "./appointments/edit/[id]/+page.server.js";
import * as patients from "./patients/+page.server.js";
import * as patientAdd from "./patients/add/+page.server.js";
import * as patientEdit from "./patients/edit/[id]/+page.server.js";
import * as dentists from "./dentists/+page.server.js";
import * as dentistAdd from "./dentists/add/+page.server.js";
import * as dentistEdit from "./dentists/edit/[id]/+page.server.js";
import * as dashboard from "./dashboard/+page.server.js";
import * as login from "./login/+page.server.js";
import * as changePassword from "./users/change-password/+page.server.js";
import { createMockEvent } from "../test/mockFactory.js";

vi.mock("#lib/api.js", async (importOriginal) => {
  const actual = /** @type {typeof import('#lib/api.js')} */ (
    await importOriginal()
  );
  return { ...actual, apiFetch: vi.fn() };
});

/** @param {string} role @param {Record<string, string>} [fields] */
function eventFor(role, fields = { id: "1", status: "COMPLETED" }) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return createMockEvent({
    locals: {
      user: { id: 5, email: "r@x.test", role },
      authToken: "tok",
    },
    params: { id: "1" },
    url: new URL("http://localhost/x"),
    request: { formData: vi.fn().mockResolvedValue(data) },
  });
}

const PAGES = {
  appointments,
  "appointments/add": appointmentAdd,
  "appointments/edit": appointmentEdit,
  patients,
  "patients/add": patientAdd,
  "patients/edit": patientEdit,
  dentists,
  "dentists/add": dentistAdd,
  "dentists/edit": dentistEdit,
  dashboard,
};

/**
 * Status of a guard rejection, whether thrown as `error()` or returned as `fail()`.
 * @param {() => any} run
 */
async function statusOf(run) {
  try {
    return (await run())?.status;
  } catch (thrown) {
    return /** @type {any} */ (thrown).status;
  }
}

describe.each(["RECEPTIONIST", "OTHER"])("Closed pages for %s", (role) => {
  beforeEach(() => vi.resetAllMocks());

  it.each(Object.entries(PAGES))(
    "%s answers 403 on load and every action before any backend call",
    async (_name, module) => {
      const page = /** @type {any} */ (module);
      expect(await statusOf(() => page.load(eventFor(role)))).toBe(403);
      for (const action of Object.values(page.actions ?? {})) {
        expect(await statusOf(() => action(eventFor(role)))).toBe(403);
      }
      expect(api.apiFetch).not.toHaveBeenCalled();
    },
  );
});

describe("Reception entry points", () => {
  beforeEach(() => vi.resetAllMocks());

  it("sends / to the reception home", async () => {
    await expect(landing.load(eventFor("RECEPTIONIST"))).rejects.toMatchObject({
      status: 303,
      location: "/reception",
    });
    expect(api.apiFetch).not.toHaveBeenCalled();
  });

  it.each([
    [false, "", "/reception"],
    [false, "/appointments", "/reception"],
    [true, "/reception", "/users/change-password?redirectTo=%2Freception"],
    [true, "", "/reception"],
  ])(
    "login (mustChangePassword %s, redirectTo '%s') lands on %s",
    async (mustChangePassword, redirectTo, location) => {
      vi.mocked(api.apiFetch).mockResolvedValue({
        token: "t",
        role: "RECEPTIONIST",
        mustChangePassword,
      });
      await expect(
        login.actions.default(eventFor("RECEPTIONIST", { redirectTo })),
      ).rejects.toMatchObject({ status: 303, location });
    },
  );

  it.each(["", "/appointments"])(
    "after changing the password (redirectTo '%s') lands on /reception",
    async (redirectTo) => {
      vi.mocked(api.apiFetch).mockResolvedValue({
        token: "t2",
        role: "RECEPTIONIST",
      });
      await expect(
        changePassword.actions.default(
          eventFor("RECEPTIONIST", {
            currentPassword: "temporal1",
            newPassword: "nueva-clave",
            confirmPassword: "nueva-clave",
            redirectTo,
          }),
        ),
      ).rejects.toMatchObject({ status: 303, location: "/reception" });
    },
  );
});
