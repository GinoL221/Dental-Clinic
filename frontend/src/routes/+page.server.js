import { fail, redirect } from "@sveltejs/kit";
import {
  apiFetch,
  getAuthHeaders,
  isUncertainBackendError,
} from "../lib/api.js";
import { executeAppointmentStatusUpdate } from "../lib/server/appointmentStatusAction.js";
import { resolveMutationError } from "../lib/serverErrors.js";
import { BACKEND_UNAVAILABLE_MESSAGE } from "../lib/sessionGuard.js";
import { parseNumericId } from "../lib/validation/routeId.js";

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
  const demoMode =
    typeof process !== "undefined" && process.env?.APP_DEMO_ENABLED === "true";

  if (!locals?.user || !locals.authToken) {
    return { demoMode };
  }

  const token = locals.authToken;
  const clinicNowIso = new Date().toISOString();

  if (locals.user.role === "DENTIST") {
    let auxiliaryFailed = false;
    try {
      const [rawAppointments, rawPatients] = await Promise.all([
        apiFetch("/api/appointments", { headers: getAuthHeaders(token) }),
        apiFetch("/api/patients", { headers: getAuthHeaders(token) }).catch(
          () => {
            auxiliaryFailed = true;
            return [];
          },
        ),
      ]);

      const appointments = Array.isArray(rawAppointments)
        ? rawAppointments
        : [];
      const patients = Array.isArray(rawPatients) ? rawPatients : [];

      return {
        demoMode,
        isDentistHome: true,
        appointments,
        patients,
        clinicNowIso,
        ...(auxiliaryFailed
          ? {
              partialWarning:
                "No pudimos cargar los datos de los pacientes en este momento.",
            }
          : {}),
      };
    } catch {
      return {
        demoMode,
        isDentistHome: true,
        appointments: [],
        patients: [],
        clinicNowIso,
        loadError: "No pudimos cargar tu jornada de hoy.",
      };
    }
  }

  if (locals.user.role !== "PATIENT") {
    return { demoMode };
  }

  let auxiliaryFailed = false;

  try {
    const [rawAppointments, rawDentists] = await Promise.all([
      apiFetch("/api/appointments", { headers: getAuthHeaders(token) }),
      apiFetch("/api/dentists", { headers: getAuthHeaders(token) }).catch(
        () => {
          auxiliaryFailed = true;
          return [];
        },
      ),
    ]);

    const appointments = Array.isArray(rawAppointments) ? rawAppointments : [];
    const dentists = Array.isArray(rawDentists) ? rawDentists : [];

    return {
      demoMode,
      isPatientHome: true,
      appointments,
      dentists,
      clinicNowIso,
      ...(auxiliaryFailed
        ? {
            partialWarning:
              "No pudimos cargar los datos de los odontólogos en este momento.",
          }
        : {}),
    };
  } catch {
    return {
      demoMode,
      isPatientHome: true,
      appointments: [],
      dentists: [],
      clinicNowIso,
      loadError: "No pudimos cargar tu próximo turno.",
    };
  }
}

/** @type {import('./$types').Actions} */
export const actions = {
  cancel: async ({ request, locals }) => {
    if (locals.backendUnavailable) {
      return fail(503, {
        cancelSuccess: false,
        cancelError: BACKEND_UNAVAILABLE_MESSAGE,
        cancelConflict: false,
      });
    }

    if (!locals.user || !locals.authToken) {
      throw redirect(303, "/login");
    }

    if (locals.user.role !== "PATIENT") {
      return fail(403, {
        cancelSuccess: false,
        cancelError: "No tenés permisos para cancelar turnos desde acá.",
        cancelConflict: false,
      });
    }

    const data = await request.formData();
    const id = parseNumericId(data.get("id"));
    if (!id) {
      return fail(400, {
        cancelSuccess: false,
        cancelError: "Identificador de turno inválido.",
        cancelConflict: false,
      });
    }

    try {
      await apiFetch(`/api/appointments/${id}/cancel`, {
        method: "PATCH",
        headers: getAuthHeaders(locals.authToken),
      });

      return { cancelSuccess: true, cancelledId: id };
    } catch (error) {
      const err = /** @type {any} */ (error);
      const status = isUncertainBackendError(err)
        ? 503
        : err?.status === 409
          ? 409
          : err?.status === 404
            ? 404
            : err?.status === 403
              ? 403
              : 400;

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
      allowedRoles: ["DENTIST"],
    }),
};
