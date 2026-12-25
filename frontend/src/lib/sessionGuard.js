import { error, redirect } from "@sveltejs/kit";
import { buildLoginRedirectUrl } from "./validation/redirectTo.js";

export const BACKEND_UNAVAILABLE_MESSAGE =
  "El servicio no está disponible temporalmente. Tu sesión se conserva; intentá nuevamente en unos segundos.";

/**
 * Enforces an authenticated session inside guarded leaf `+page.server.js`
 * loaders. Checks `locals.backendUnavailable` before missing-session redirects
 * so transient backend outages render `+error.svelte` (503) instead of bouncing
 * users to `/login` (including during client-side `__data.json` navigation).
 *
 * @param {App.Locals | Record<string, any> | null | undefined} locals
 * @param {URL | null | undefined} [url]
 * @returns {{ user: NonNullable<App.Locals['user']>, authToken: string }}
 */
export function requireSession(locals, url) {
  if (locals?.backendUnavailable) {
    throw error(503, BACKEND_UNAVAILABLE_MESSAGE);
  }
  if (!locals?.user || !locals?.authToken) {
    throw redirect(303, buildLoginRedirectUrl(url));
  }
  return { user: locals.user, authToken: locals.authToken };
}
