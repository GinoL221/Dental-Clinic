import { redirect } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders } from "#lib/api.js";
import { requireFrontDesk, requireSession } from "#lib/sessionGuard.js";

/** @type {(event: { locals: App.Locals, url: URL }) => Promise<{}>} */
export async function loadFrontDesk({ locals, url }) {
  requireFrontDesk(requireSession(locals, url).user);
  return {};
}

/**
 * Guards a front desk action and reads the named fields. Personal data goes to
 * the API in the body, never in the URL, and is never logged.
 *
 * @param {{ request: Request, locals: App.Locals }} event
 * @param {string[]} names
 */
export async function readFrontDeskForm({ request, locals }, names) {
  if (!locals.user || !locals.authToken) {
    throw redirect(303, "/login");
  }
  requireFrontDesk(locals.user);
  const token = locals.authToken;
  const data = await request.formData();
  return {
    /** What was typed, to keep it on screen after an error. */
    typed: Object.fromEntries(
      names
        .filter((name) => data.has(name))
        .map((name) => [name, String(data.get(name))]),
    ),
    /** @param {string} path @param {Record<string, unknown>} body */
    send: (path, body) =>
      apiFetch(`/api/reception/patients${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(token),
        },
        body: JSON.stringify(body),
      }),
  };
}
