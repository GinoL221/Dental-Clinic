import { error } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders } from "#lib/api.js";
import { requireSession } from "#lib/sessionGuard.js";

const LOAD_ERROR = "Error al cargar las cuentas de recepción";

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
  const { user, authToken: token } = requireSession(locals, url);
  if (user.role !== "ADMIN") {
    throw error(
      403,
      "No tenés permisos para ver las cuentas de recepción. Solo los administradores pueden acceder a esta página.",
    );
  }
  try {
    const receptionists = await apiFetch("/api/receptionists", {
      headers: getAuthHeaders(token),
    });
    if (Array.isArray(receptionists)) return { receptionists, user };
  } catch {
    // Reported below: a failed load is never shown as an empty list.
  }
  return { receptionists: [], user, error: LOAD_ERROR };
}
