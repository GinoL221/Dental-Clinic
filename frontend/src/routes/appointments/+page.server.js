import { redirect } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders } from "../../lib/api.js";
import { resolveMutationError } from "../../lib/serverErrors.js";
import { requireSession } from "../../lib/sessionGuard.js";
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
    let auxiliaryFailed = false;
    const [res, patients, dentists] = await Promise.all([
      apiFetch("/api/appointments/search", { headers: getAuthHeaders(token) }),
      isPatient
        ? Promise.resolve(selfPatient)
        : apiFetch("/api/patients", { headers: getAuthHeaders(token) }).catch(
            () => {
              auxiliaryFailed = true;
              return [];
            },
          ),
      apiFetch("/api/dentists", { headers: getAuthHeaders(token) }).catch(
        () => {
          auxiliaryFailed = true;
          return [];
        },
      ),
    ]);

    const appointments = Array.isArray(res) ? res : res?.content || [];
    return {
      appointments,
      patients,
      dentists,
      user,
      ...(auxiliaryFailed
        ? {
            partialWarning:
              "Algunos nombres de pacientes u odontólogos no pudieron cargarse en este momento.",
          }
        : {}),
    };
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
      return {
        success: false,
        error: resolveMutationError(error, {
          uncertainMessage:
            "No pudimos confirmar si el turno se eliminó. Recargá la lista para comprobar su estado antes de volver a intentarlo.",
          fallbackMessage: "Error al eliminar el turno.",
        }),
      };
    }
  },
};
