import { redirect } from "@sveltejs/kit";
import {
  apiFetch,
  getAuthHeaders,
  isUncertainBackendError,
} from "../../../lib/api.js";
import {
  handleLoaderError,
  resolveMutationError,
} from "../../../lib/serverErrors.js";
import {
  requireClinicRole,
  requireSession,
} from "../../../lib/sessionGuard.js";
import { validateBookingDate } from "../../../lib/utils/landingBooking.js";
import { parseNumericId } from "../../../lib/validation/routeId.js";

/**
 * A 2xx only confirms a booking when it carries what the confirmation shows.
 *
 * @param {any} receipt
 */
function isBookingReceipt(receipt) {
  return Boolean(receipt?.id && receipt.date && receipt.time);
}

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
  const { user, authToken: token } = requireSession(locals, url);
  requireClinicRole(user);
  const isPatient = user.role === "PATIENT";
  const isDentist = user.role === "DENTIST";

  try {
    const [patients, dentists] = await Promise.all([
      isPatient
        ? Promise.resolve([])
        : apiFetch("/api/patients", { headers: getAuthHeaders(token) }),
      apiFetch("/api/dentists", { headers: getAuthHeaders(token) }),
    ]);

    if (isPatient) {
      const searchParams = url?.searchParams;
      const rawDentistId = parseNumericId(searchParams?.get("dentistId"));
      const initialDentistId =
        rawDentistId &&
        Array.isArray(dentists) &&
        dentists.some((/** @type {any} */ d) => String(d.id) === rawDentistId)
          ? rawDentistId
          : null;
      const rawDate = (searchParams?.get("date") || "").trim();
      const initialDate =
        rawDate && validateBookingDate(rawDate) === "" ? rawDate : "";
      const fromCover = searchParams?.get("fromCover") === "1";

      /** @type {string[] | null} */
      let initialSlots = null;
      let initialSlotsError = "";

      if (initialDentistId && initialDate) {
        try {
          const slots = await apiFetch(
            `/api/appointments/availability?dentistId=${initialDentistId}&date=${encodeURIComponent(initialDate)}`,
            { headers: getAuthHeaders(token) },
          );
          if (
            Array.isArray(slots) &&
            slots.every((slot) => typeof slot === "string")
          ) {
            initialSlots = slots;
          } else {
            initialSlotsError =
              "No pudimos consultar los horarios libres en este momento.";
          }
        } catch (availErr) {
          initialSlotsError = resolveMutationError(availErr, {
            uncertainMessage:
              "No pudimos consultar los horarios libres en este momento.",
            fallbackMessage: "No pudimos consultar los horarios libres.",
          });
        }
      }

      return {
        patients: [],
        dentists,
        isPatient: true,
        user,
        initialDentistId,
        initialDate,
        fromCover,
        initialSlots,
        initialSlotsError,
        clinicNowIso: new Date().toISOString(),
      };
    }

    return {
      patients,
      dentists,
      isPatient: false,
      user,
      ...(isDentist
        ? {
            initialDentistId: user.id != null ? String(user.id) : null,
            clinicNowIso: new Date().toISOString(),
          }
        : {}),
    };
  } catch (err) {
    handleLoaderError(err, {
      forbiddenMessage: "No tenés permisos para programar turnos.",
      fallbackMessage: "No pudimos cargar los datos para programar el turno.",
    });
  }
}

/** @type {import('./$types').Actions} */
export const actions = {
  default: async ({ request, locals }) => {
    if (!locals.user || !locals.authToken) {
      throw redirect(303, "/login");
    }
    requireClinicRole(locals.user);

    const token = locals.authToken;
    const isPatient = locals.user.role === "PATIENT";
    const isDentist = locals.user.role === "DENTIST";
    const data = await request.formData();
    const patientId = String(data.get("patientId") || "");
    const dentistId = String(data.get("dentistId") || "");
    const appointmentDate = String(data.get("appointmentDate") || "");
    const appointmentTime = String(data.get("appointmentTime") || "");
    const description = String(data.get("description") || "");

    let resolvedPatientId = null;
    if (isPatient) {
      resolvedPatientId = locals.user.id;
    } else if (patientId) {
      resolvedPatientId = parseInt(patientId);
    }

    let resolvedDentistId = null;
    if (isDentist) {
      resolvedDentistId = locals.user.id;
    } else if (dentistId) {
      resolvedDentistId = parseInt(dentistId);
    }

    const appointmentData = {
      patientId: resolvedPatientId,
      dentistId: resolvedDentistId,
      date: appointmentDate,
      time: appointmentTime,
      description: description || "",
    };

    try {
      const created = await apiFetch("/api/appointments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(token),
        },
        body: JSON.stringify(appointmentData),
      });

      if (isPatient) {
        // Thrown without a status, so it is reported like a lost response.
        if (!isBookingReceipt(created)) {
          throw new Error("Invalid booking receipt");
        }
        return {
          success: true,
          confirmedAppointment: created,
        };
      }

      throw redirect(303, "/appointments");
    } catch (error) {
      const err = /** @type {any} */ (error);
      if (err.status === 303 || err.status === 302 || err.status === 307) {
        throw err;
      }

      return {
        success: false,
        ...(isPatient
          ? {
              conflict: err.status === 409,
              uncertain: isUncertainBackendError(err),
            }
          : {}),
        // A validation 400 carries fieldErrors whose joined message would duplicate
        // what FormCard's list and the inline marks already show — expose the map alone.
        ...(err.fieldErrors && typeof err.fieldErrors === "object"
          ? { fieldErrors: err.fieldErrors }
          : {
              error: resolveMutationError(err, {
                uncertainMessage:
                  "No pudimos confirmar si el turno se guardó. Revisá la lista de turnos antes de volver a intentarlo.",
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
        },
      };
    }
  },
};
