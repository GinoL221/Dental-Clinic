import { redirect } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders } from "../../lib/api.js";
import { requireSession } from "../../lib/sessionGuard.js";
import { usefulErrorMessage } from "../../lib/utils/formatters.js";
import { parseNumericId } from "../../lib/validation/routeId.js";

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
  const { user, authToken: token } = requireSession(locals, url);
  const isPatient = user.role === "PATIENT";
  const selfPatient =
    isPatient && user.id != null && (user.firstName || user.lastName)
      ? [
          {
            id: user.id,
            firstName: user.firstName || "",
            lastName: user.lastName || "",
          },
        ]
      : [];

  try {
    const [res, patients, dentists] = await Promise.all([
      apiFetch("/api/appointments/search", { headers: getAuthHeaders(token) }),
      isPatient
        ? Promise.resolve(selfPatient)
        : apiFetch("/api/patients", { headers: getAuthHeaders(token) }).catch(
            () => [],
          ),
      apiFetch("/api/dentists", { headers: getAuthHeaders(token) }).catch(
        () => [],
      ),
    ]);

    const appointments = Array.isArray(res) ? res : res?.content || [];
    return { appointments, patients, dentists, user };
  } catch {
    return {
      appointments: [],
      patients: [],
      dentists: [],
      user,
      error: "Error al cargar turnos",
    };
  }
}

/** @type {import('./$types').Actions} */
export const actions = {
  delete: async ({ request, locals }) => {
    if (!locals.user || !locals.authToken) {
      throw redirect(303, "/login");
    }

    const token = locals.authToken;
    const data = await request.formData();
    const id = parseNumericId(data.get("id"));
    if (!id) {
      return {
        success: false,
        error: "Identificador de turno inválido.",
      };
    }

    try {
      await apiFetch(`/api/appointments/${id}`, {
        method: "DELETE",
        headers: getAuthHeaders(token),
      });
      return { success: true };
    } catch (error) {
      const err = /** @type {any} */ (error);
      return {
        success: false,
        error: usefulErrorMessage(err?.message)
          ? err.message
          : "Error al eliminar el turno.",
      };
    }
  },
};
