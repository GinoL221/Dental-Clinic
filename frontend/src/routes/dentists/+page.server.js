import { redirect } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders } from "../../lib/api.js";
import { resolveMutationError } from "../../lib/serverErrors.js";
import { requireClinicRole, requireSession } from "../../lib/sessionGuard.js";
import { parseNumericId } from "../../lib/validation/routeId.js";

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
  const { user, authToken: token } = requireSession(locals, url);
  requireClinicRole(user);
  try {
    const dentists = await apiFetch("/api/dentists", {
      headers: getAuthHeaders(token),
    });
    return { dentists, user };
  } catch {
    return {
      dentists: [],
      user,
      error: "Error al cargar odontólogos",
    };
  }
}

/** @type {import('./$types').Actions} */
export const actions = {
  delete: async ({ request, locals }) => {
    if (!locals.user || !locals.authToken) {
      throw redirect(303, "/login");
    }
    requireClinicRole(locals.user);

    const token = locals.authToken;
    const data = await request.formData();
    const id = parseNumericId(data.get("id"));
    if (!id) {
      return {
        success: false,
        error: "Identificador de odontólogo inválido.",
      };
    }

    try {
      await apiFetch(`/api/dentists/${id}`, {
        method: "DELETE",
        headers: getAuthHeaders(token),
      });
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: resolveMutationError(error, {
          uncertainMessage:
            "No pudimos confirmar si el odontólogo se eliminó. Recargá la lista para comprobar su estado antes de volver a intentarlo.",
          fallbackMessage:
            "No se puede eliminar el odontólogo porque tiene turnos asociados.",
        }),
      };
    }
  },
};
