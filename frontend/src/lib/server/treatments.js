import { error, redirect } from "@sveltejs/kit";
import { requireSession } from "../sessionGuard.js";

/** @param {{ role?: string }} user */
function requireAdmin(user) {
  if (user.role !== "ADMIN") {
    throw error(
      403,
      "No tenés permisos para ver las prestaciones. Solo los administradores pueden acceder a esta página.",
    );
  }
}

/**
 * Loader guard: the catalogue is administration's only.
 *
 * @param {App.Locals} locals
 * @param {URL} url
 * @returns {string} the session token
 */
export function requireCatalogueAccess(locals, url) {
  const { user, authToken } = requireSession(locals, url);
  requireAdmin(user);
  return authToken;
}

/**
 * Action guard.
 *
 * @param {App.Locals} locals
 * @returns {string} the session token
 */
export function requireCatalogueWriter(locals) {
  if (!locals.user || !locals.authToken) {
    throw redirect(303, "/login");
  }
  requireAdmin(locals.user);
  return locals.authToken;
}

/** @param {FormData} data */
export function readTreatmentFields(data) {
  return {
    name: String(data.get("name") || ""),
    durations: data.getAll("durations").map(Number),
    directBooking: data.has("directBooking"),
  };
}
