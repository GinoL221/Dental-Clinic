import { restoreLegacyReason } from "./legacyReason.js";
import { error, redirect } from "@sveltejs/kit";
import {
  apiFetch,
  getAuthHeaders,
  isUncertainBackendError,
} from "../../../../lib/api.js";
import {
  handleLoaderError,
  resolveMutationError,
} from "../../../../lib/serverErrors.js";
import { getDemoConfig } from "../../../../lib/server/demoConfig.js";
import {
  requireClinicRole,
  requireSession,
} from "../../../../lib/sessionGuard.js";
import {
  usefulErrorMessage,
  getStatusLabel,
} from "../../../../lib/utils/formatters.js";
import { canTransition } from "../../../../lib/utils/statusMachine.js";
import { parseNumericId } from "../../../../lib/validation/routeId.js";

/** @type {import('./$types').PageServerLoad} */
export async function load({ params, locals, url }) {
  const { user, authToken: token } = requireSession(locals, url);
  requireClinicRole(user);

  const appointmentId = parseNumericId(params.id);
  if (!appointmentId) {
    throw error(400, "Identificador de turno inválido.");
  }

  try {
    const [appointment, patients, dentists] = await Promise.all([
      apiFetch(`/api/appointments/${appointmentId}`, {
        headers: getAuthHeaders(token),
      }),
      apiFetch("/api/patients", { headers: getAuthHeaders(token) }),
      apiFetch("/api/dentists", { headers: getAuthHeaders(token) }),
    ]);

    return { appointment, patients, dentists };
  } catch (err) {
    handleLoaderError(err, {
      notFoundMessage: "Turno no encontrado.",
      forbiddenMessage: "No tenés permisos para editar este turno.",
      fallbackMessage: "No pudimos cargar los datos del turno.",
    });
  }
}

/** @type {import('./$types').Actions} */
export const actions = {
  default: async ({ params, request, locals }) => {
    if (!locals.user || !locals.authToken) {
      throw redirect(303, "/login");
    }
    requireClinicRole(locals.user);

    const appointmentId = parseNumericId(params.id);
    if (!appointmentId) {
      return {
        success: false,
        error: "Identificador de turno inválido.",
      };
    }

    const token = locals.authToken;
    const data = await request.formData();
    const patientId = String(data.get("patientId") || "");
    const dentistId = String(data.get("dentistId") || "");
    const appointmentDate = String(data.get("appointmentDate") || "");
    const appointmentTime = String(data.get("appointmentTime") || "");
    const description = String(data.get("description") || "");
    // P-6c (design.md §7): status comes as its own field. The PUT DTO
    // (AppointmentRequestDTO) has NO status field, so a status change is a
    // SECOND request (PATCH /appointments/{id}/status, Map body {status}) —
    // the same endpoint the dashboard's updateStatus action uses. If no
    // status field was submitted (terminal states render none), the old
    // PUT-only flow runs untouched.
    const status = String(data.get("status") || "");

    const appointmentData = {
      patientId: patientId ? parseInt(patientId) : null,
      dentistId: dentistId ? parseInt(dentistId) : null,
      date: appointmentDate,
      time: appointmentTime,
      description: description || "",
    };

    try {
      /** @type {any} */
      let current = null;
      if (status) {
        // Only fetched when a status change was requested: validates the
        // transition locally (mirroring AppointmentStatus.canTransitionTo)
        // and detects no-op submissions before touching the backend.
        current = await apiFetch(`/api/appointments/${appointmentId}`, {
          headers: getAuthHeaders(token),
        });
        if (
          current.status &&
          status !== current.status &&
          !canTransition(current.status, status)
        ) {
          return {
            success: false,
            error: `No se puede cambiar el estado de ${getStatusLabel(current.status)} a ${getStatusLabel(status)}.`,
            oldData: {
              patientId,
              dentistId,
              appointmentDate,
              appointmentTime,
              description,
              status,
            },
          };
        }
      }

      // Forms send CRLF line endings. A demo reason must match the stored text
      // exactly to count as unchanged, so send the stored value back.
      if (
        /[\r\n]/.test(description) &&
        (await getDemoConfig(locals))?.demoMode
      ) {
        const stored = (
          current ??
          (await apiFetch(`/api/appointments/${appointmentId}`, {
            headers: getAuthHeaders(token),
          }))
        )?.description;
        appointmentData.description = restoreLegacyReason(description, stored);
      }

      await apiFetch(`/api/appointments/${appointmentId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(token),
        },
        body: JSON.stringify(appointmentData),
      });

      if (status && current && status !== current.status) {
        try {
          await apiFetch(`/api/appointments/${appointmentId}/status`, {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              ...getAuthHeaders(token),
            },
            body: JSON.stringify({ status }),
          });
        } catch (statusError) {
          const statusErr = /** @type {any} */ (statusError);
          const errorMessage = isUncertainBackendError(statusErr)
            ? "Los datos del turno se actualizaron, pero no pudimos confirmar si el cambio de estado se aplicó. Revisá la lista de turnos antes de volver a intentarlo."
            : `Los datos del turno se actualizaron, pero no se pudo cambiar el estado: ${
                usefulErrorMessage(statusErr.message, statusErr)
                  ? statusErr.message
                  : "un error inesperado del servidor"
              }`;
          return {
            success: false,
            error: errorMessage,
            oldData: {
              patientId,
              dentistId,
              appointmentDate,
              appointmentTime,
              description,
              status,
            },
          };
        }
      }

      throw redirect(303, "/appointments");
    } catch (error) {
      const err = /** @type {any} */ (error);
      if (err.status === 303 || err.status === 302 || err.status === 307) {
        throw err;
      }

      return {
        success: false,
        // A validation 400 carries fieldErrors whose joined message would duplicate
        // what FormCard's list and the inline marks already show — expose the map alone.
        ...(err.fieldErrors && typeof err.fieldErrors === "object"
          ? { fieldErrors: err.fieldErrors }
          : {
              error: resolveMutationError(err, {
                uncertainMessage:
                  "No pudimos confirmar si los cambios del turno se guardaron. Revisá la lista de turnos antes de volver a intentarlo.",
                fallbackMessage:
                  "Ya existe una cita en esa fecha y hora o los datos son inválidos.",
              }),
            }),
        oldData: {
          patientId,
          dentistId,
          appointmentDate,
          appointmentTime,
          description,
          status,
        },
      };
    }
  },
};
