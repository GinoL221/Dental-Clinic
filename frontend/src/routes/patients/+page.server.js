import { error, redirect } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders } from "../../lib/api.js";
import { resolveMutationError } from "../../lib/serverErrors.js";
import { requireClinicRole, requireSession } from "../../lib/sessionGuard.js";
import { parseNumericId } from "../../lib/validation/routeId.js";
import { UNCONFIRMED_RESET_MESSAGE } from "../receptionists/resetMessages.js";

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
  const { user, authToken: token } = requireSession(locals, url);
  if (user.role !== "ADMIN" && user.role !== "DENTIST") {
    throw error(403, "No tenés permisos para ver el listado de pacientes.");
  }
  try {
    const patients = await apiFetch("/api/patients", {
      headers: getAuthHeaders(token),
    });
    return { patients, user };
  } catch {
    return {
      patients: [],
      user,
      error: "Error al cargar pacientes",
    };
  }
}

/** @type {import('./$types').Actions} */
export const actions = {
  resetPassword: async ({ request, locals }) => {
    if (!locals.user || !locals.authToken) throw redirect(303, "/login");
    if (locals.user.role !== "ADMIN")
      throw error(403, "No tenés permisos para generar contraseñas.");
    const id = parseNumericId((await request.formData()).get("id"));
    if (!id)
      return { success: false, error: "Identificador de paciente inválido." };
    try {
      const account = await apiFetch(`/api/patients/${id}/temporary-password`, {
        method: "POST",
        headers: getAuthHeaders(locals.authToken),
      });
      const password = account?.temporaryPassword;
      if (
        typeof password !== "string" ||
        !password ||
        String(account.id) !== id
      ) {
        return { success: false, error: UNCONFIRMED_RESET_MESSAGE };
      }
      return {
        reset: true,
        resetId: id,
        temporaryPassword: password,
        personName: [account.firstName, account.lastName]
          .filter(Boolean)
          .join(" "),
        personEmail: String(account.email ?? ""),
      };
    } catch (failure) {
      return {
        success: false,
        error: resolveMutationError(failure, {
          uncertainMessage: UNCONFIRMED_RESET_MESSAGE,
          fallbackMessage: "No pudimos generar la contraseña nueva.",
        }),
      };
    }
  },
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
        error: "Identificador de paciente inválido.",
      };
    }

    try {
      await apiFetch(`/api/patients/${id}`, {
        method: "DELETE",
        headers: getAuthHeaders(token),
      });
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: resolveMutationError(error, {
          uncertainMessage:
            "No pudimos confirmar si el paciente se eliminó. Recargá la lista para comprobar su estado antes de volver a intentarlo.",
          fallbackMessage:
            "No se puede eliminar el paciente porque tiene turnos asociados.",
        }),
      };
    }
  },
};
