import { apiFetch, getAuthHeaders, isAuthInvalidError } from "../api.js";
import { CATALOGUE_UNAVAILABLE_MESSAGE } from "../utils/booking.js";
import { parseNumericId } from "../validation/routeId.js";

/** @param {any} treatment */
const isTreatment = (treatment) =>
  Boolean(treatment?.id) &&
  Array.isArray(treatment.durations) &&
  Array.isArray(treatment.dentists);

/**
 * What this user can book now. A failure is reported apart from an empty
 * catalogue; a rejected session is rethrown.
 *
 * @param {string} token
 * @returns {Promise<{ treatments: any[], treatmentsError: string }>}
 */
export async function loadBookableTreatments(token) {
  try {
    const treatments = await apiFetch("/api/treatments/bookable", {
      headers: getAuthHeaders(token),
    });
    if (Array.isArray(treatments) && treatments.every(isTreatment)) {
      return { treatments, treatmentsError: "" };
    }
  } catch (err) {
    if (isAuthInvalidError(err)) throw err;
  }
  return { treatments: [], treatmentsError: CATALOGUE_UNAVAILABLE_MESSAGE };
}

/**
 * The treatment fields of a booking form. Absent ones are left out, so the
 * backend keeps the stored treatment or explains what is missing.
 *
 * @param {FormData} data
 */
export function readTreatmentChoice(data) {
  const treatmentId = String(data.get("treatmentId") || "");
  const durationMinutes = String(data.get("durationMinutes") || "");
  const id = parseNumericId(treatmentId);
  return {
    body: {
      ...(id ? { treatmentId: Number(id) } : {}),
      ...(durationMinutes ? { durationMinutes: Number(durationMinutes) } : {}),
    },
    oldData: {
      ...(treatmentId ? { treatmentId } : {}),
      ...(durationMinutes ? { durationMinutes } : {}),
    },
  };
}
