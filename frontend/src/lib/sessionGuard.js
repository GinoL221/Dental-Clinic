import { error, redirect } from "@sveltejs/kit";
import { buildLoginRedirectUrl } from "./validation/redirectTo.js";

export const BACKEND_UNAVAILABLE_MESSAGE =
  "El servicio no está disponible temporalmente. Tu sesión se conserva; intentá nuevamente en unos segundos.";

const CLINIC_ROLES = ["ADMIN", "DENTIST", "PATIENT"];

/**
 * Closes the clinical pages (appointments, patients, dentists, dashboard) to any
 * other role before the backend is called. Deny by default: these pages treat
 * "not a patient nor a dentist" as administration.
 *
 * @param {{ role?: string }} user
 */
export function requireClinicRole(user) {
  if (!CLINIC_ROLES.includes(user.role ?? "")) {
    throw error(403, "No tenés permisos para acceder a este contenido.");
  }
}

/**
 * Opens the patient screens of the front desk to reception and administration
 * only, before the backend is called.
 *
 * @param {{ role?: string }} user
 */
export function requireFrontDesk(user) {
  if (user.role !== "RECEPTIONIST" && user.role !== "ADMIN") {
    throw error(403, "Esta pantalla es solo para recepción y administración.");
  }
}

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
