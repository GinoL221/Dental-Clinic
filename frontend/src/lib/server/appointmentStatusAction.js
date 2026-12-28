import { fail, redirect } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders, isUncertainBackendError } from "../api.js";
import { resolveMutationError } from "../serverErrors.js";
import { BACKEND_UNAVAILABLE_MESSAGE } from "../sessionGuard.js";
import { ALLOWED_DENTIST_STATUSES } from "../utils/dentistSchedule.js";
import { parseNumericId } from "../validation/routeId.js";

/**
 * Executes a `PATCH /api/appointments/{id}/status` form action with consistent
 * authorization, validation, conflict (`409`), and uncertain-outcome (`503`) handling.
 *
 * @param {{
 *   request: Request,
 *   locals: App.Locals,
 *   allowedRoles?: string[]
 * }} params
 */
export async function executeAppointmentStatusUpdate({
  request,
  locals,
  allowedRoles = ["DENTIST"],
}) {
  if (locals.backendUnavailable) {
    return fail(503, {
      statusSuccess: false,
      statusError: BACKEND_UNAVAILABLE_MESSAGE,
      statusConflict: false,
    });
  }

  if (!locals.user || !locals.authToken) {
    throw redirect(303, "/login");
  }

  if (!allowedRoles.includes(locals.user.role)) {
    return fail(403, {
      statusSuccess: false,
      statusError: "No tenés permisos para cambiar el estado de este turno.",
      statusConflict: false,
    });
  }

  const data = await request.formData();
  const id = parseNumericId(data.get("id"));
  if (!id) {
    return fail(400, {
      statusSuccess: false,
      statusError: "Identificador de turno inválido.",
      statusConflict: false,
    });
  }

  const status = String(data.get("status") || "").trim();
  if (!ALLOWED_DENTIST_STATUSES.includes(status)) {
    return fail(400, {
      statusSuccess: false,
      statusError: "Estado de turno inválido.",
      statusConflict: false,
    });
  }

  try {
    await apiFetch(`/api/appointments/${id}/status`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(locals.authToken),
      },
      body: JSON.stringify({ status }),
    });

    return {
      statusSuccess: true,
      updatedId: id,
      updatedStatus: status,
    };
  } catch (error) {
    const err = /** @type {any} */ (error);
    const httpStatus = isUncertainBackendError(err)
      ? 503
      : err?.status === 409
        ? 409
        : err?.status === 404
          ? 404
          : err?.status === 403
            ? 403
            : 400;

    return fail(httpStatus, {
      statusSuccess: false,
      statusError: resolveMutationError(err, {
        uncertainMessage:
          "No pudimos confirmar si cambió el estado del turno. Recargá la página para comprobarlo antes de volver a intentarlo.",
        fallbackMessage: "No pudimos actualizar el estado del turno.",
      }),
      statusConflict: err?.status === 409,
    });
  }
}
