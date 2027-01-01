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
  loadBookableTreatments,
  readTreatmentChoice,
} from "../../../lib/server/booking.js";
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
  return Boolean(
    receipt?.date &&
    receipt.time &&
    receipt.treatmentName &&
    receipt.durationMinutes,
  );
}

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
  const { user, authToken: token } = requireSession(locals, url);
  requireClinicRole(user);
  const isPatient = user.role === "PATIENT";
  const isDentist = user.role === "DENTIST";

  try {
    const [patients, dentists, catalogue] = await Promise.all([
      isPatient
        ? Promise.resolve([])
        : apiFetch("/api/patients", { headers: getAuthHeaders(token) }),
      apiFetch("/api/dentists", { headers: getAuthHeaders(token) }),
      loadBookableTreatments(token),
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

      return {
        patients: [],
        dentists,
        ...catalogue,
        isPatient: true,
        user,
        initialDentistId,
        initialDate,
        fromCover,
        clinicNowIso: new Date().toISOString(),
      };
    }

    return {
      patients,
      dentists,
      ...catalogue,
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

    const treatment = readTreatmentChoice(data);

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

    const oldData = {
      patientId,
      dentistId,
      appointmentDate,
      appointmentTime,
      description,
      ...treatment.oldData,
    };
    if (treatment.error) {
      return {
        success: false,
        ...(isPatient ? { conflict: false, uncertain: false } : {}),
        error: treatment.error,
        oldData,
      };
    }

    const appointmentData = {
      patientId: resolvedPatientId,
      dentistId: resolvedDentistId,
      date: appointmentDate,
      time: appointmentTime,
      description: description || "",
      ...treatment.body,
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

      // Thrown without a status, so it is reported like a lost response.
      if (
        !parseNumericId(created?.id) ||
        (isPatient && !isBookingReceipt(created))
      ) {
        throw new Error("Invalid booking receipt");
      }
      if (isPatient) {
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
          : err.status === 409
            ? { conflict: true }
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
        oldData,
      };
    }
  },
};
