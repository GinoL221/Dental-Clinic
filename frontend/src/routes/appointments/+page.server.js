import { fail, redirect } from "@sveltejs/kit";
import {
  apiFetch,
  getAuthHeaders,
  isUncertainBackendError,
} from "../../lib/api.js";
import { executeAppointmentStatusUpdate } from "../../lib/server/appointmentStatusAction.js";
import { resolveMutationError } from "../../lib/serverErrors.js";
import { requireSession } from "../../lib/sessionGuard.js";
import { parseNumericId } from "../../lib/validation/routeId.js";

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
  const { user, authToken: token } = requireSession(locals, url);
  const isPatient = user.role === "PATIENT";
  const isDentist = user.role === "DENTIST";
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
    const appointmentsEndpoint =
      isPatient || isDentist ? "/api/appointments" : "/api/appointments/search";
    const [res, patients, dentists] = await Promise.all([
      apiFetch(appointmentsEndpoint, { headers: getAuthHeaders(token) }),
      isPatient
        ? Promise.resolve(selfPatient)
        : apiFetch("/api/patients", { headers: getAuthHeaders(token) }).catch(
            () => {
              auxiliaryFailed = true;
              return [];
            },
          ),
      isDentist
        ? Promise.resolve([])
        : apiFetch("/api/dentists", { headers: getAuthHeaders(token) }).catch(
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
      ...(isPatient || isDentist
        ? { clinicNowIso: new Date().toISOString() }
        : {}),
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
  cancel: async ({ request, locals }) => {
    if (!locals.user || !locals.authToken) {
      throw redirect(303, "/login");
    }

    if (locals.user.role !== "PATIENT") {
      return fail(403, {
        cancelSuccess: false,
        cancelError: "No tenés permisos para cancelar turnos desde acá.",
      });
    }

    const token = locals.authToken;
    const data = await request.formData();
    const id = parseNumericId(data.get("id"));
    if (!id) {
      return fail(400, {
        cancelSuccess: false,
        cancelError: "Identificador de turno inválido.",
      });
    }

    try {
      await apiFetch(`/api/appointments/${id}/cancel`, {
        method: "PATCH",
        headers: getAuthHeaders(token),
      });
      return {
        cancelSuccess: true,
        cancelledId: id,
      };
    } catch (error) {
      const err = /** @type {any} */ (error);
      let status = 400;
      if (isUncertainBackendError(err)) {
        status = 503;
      } else if (err?.status === 409) {
        status = 409;
      } else if (err?.status === 404) {
        status = 404;
      } else if (err?.status === 403) {
        status = 403;
      }

      return fail(status, {
        cancelSuccess: false,
        cancelError: resolveMutationError(err, {
          uncertainMessage:
            "No pudimos confirmar si el turno se canceló. Recargá la página para comprobar su estado antes de volver a intentarlo.",
          fallbackMessage: "No pudimos cancelar el turno.",
        }),
        cancelConflict: err?.status === 409,
      });
    }
  },
  updateStatus: async ({ request, locals }) =>
    executeAppointmentStatusUpdate({
      request,
      locals,
      allowedRoles: ["DENTIST", "ADMIN"],
    }),
};
