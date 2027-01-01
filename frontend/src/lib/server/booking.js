import { apiFetch, getAuthHeaders, isAuthInvalidError } from "../api.js";
import { CATALOGUE_UNAVAILABLE_MESSAGE } from "../utils/booking.js";
import { parseNumericId } from "../validation/routeId.js";

/** @param {any} treatment */
const isTreatment = (treatment) =>
  Boolean(treatment?.id) &&
  Boolean(treatment.specialty?.id && treatment.specialty.name) &&
  Array.isArray(treatment.durations) &&
  Array.isArray(treatment.dentists);

/**
 * Only the failure's shape: never the message, token or account data.
 *
 * @param {{ status?: number, kind?: string }} failure
 */
function logCatalogueFailure({ status, kind }) {
  // eslint-disable-next-line no-console -- utils/logger-server.js is CommonJS and cannot be imported here.
  console.error("Bookable treatments load failed", { status, kind });
}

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
    logCatalogueFailure({ kind: "malformed" });
  } catch (err) {
    if (isAuthInvalidError(err)) throw err;
    logCatalogueFailure(/** @type {any} */ (err) ?? {});
  }
  return { treatments: [], treatmentsError: CATALOGUE_UNAVAILABLE_MESSAGE };
}

const INVALID_DURATION_MESSAGE =
  "La duración elegida no es válida. Elegí una de las opciones.";

/**
 * The treatment fields of a booking form. Absent ones are left out, so the
 * backend keeps the stored treatment or explains what is missing. A submitted
 * duration that is not a positive integer is an `error`, never left out, and
 * is not sent back to the form.
 *
 * @param {FormData} data
 */
export function readTreatmentChoice(data) {
  const treatmentId = String(data.get("treatmentId") || "");
  const durationMinutes = String(data.get("durationMinutes") || "");
  const id = parseNumericId(treatmentId);
  const minutes = parseNumericId(durationMinutes);
  const invalidDuration = data.has("durationMinutes") && !minutes;
  return {
    body: {
      ...(id ? { treatmentId: Number(id) } : {}),
      ...(minutes ? { durationMinutes: Number(minutes) } : {}),
    },
    oldData: {
      ...(treatmentId ? { treatmentId } : {}),
      ...(minutes ? { durationMinutes } : {}),
    },
    error: invalidDuration ? INVALID_DURATION_MESSAGE : "",
  };
}
