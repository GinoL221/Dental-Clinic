import { error, fail, redirect } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders, isUncertainBackendError } from "#lib/api.js";
import { logLoadFailure } from "#lib/server/logLoadFailure.js";
import { requireFrontDesk, requireSession } from "#lib/sessionGuard.js";
import { getClinicTodayIso, isValidIsoDate } from "#lib/utils/clinicClock.js";
import { usefulErrorMessage } from "#lib/utils/formatters.js";
import { parseNumericId } from "#lib/validation/routeId.js";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const FAILED = { outcome: /** @type {const} */ ("failed") };

/**
 * The search in the address. Anything unusable is left out instead of failing.
 *
 * @param {URLSearchParams} params
 * @param {string} today
 */
function readSearch(params, today) {
  const from = params.get("from") ?? "";
  const usable = isValidIsoDate(from) && from >= today;
  const after = params.get("after") ?? "";
  const afterDate = params.get("afterDate") ?? "";
  const period = params.get("period") ?? "";
  return {
    treatmentId: String(parseNumericId(params.get("treatmentId")) ?? ""),
    dentistId: String(parseNumericId(params.get("dentistId")) ?? ""),
    period: ["MORNING", "AFTERNOON"].includes(period) ? period : "",
    from: usable ? from : today,
    after: usable && TIME.test(after) ? after : "",
    ...(usable && TIME.test(after) && isValidIsoDate(afterDate)
      ? { afterDate }
      : {}),
  };
}

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url, params }) {
  const { user, authToken } = requireSession(locals, url);
  requireFrontDesk(user);
  const id = parseNumericId(params.id);
  if (!id) throw error(404, "No encontramos esa página.");
  const get = (/** @type {string} */ path) =>
    apiFetch(`/api/reception${path}`, { headers: getAuthHeaders(authToken) });

  const today = getClinicTodayIso();
  const search = readSearch(url.searchParams, today);
  try {
    const [patient, treatments] = await Promise.all([
      get(`/patients/${id}/appointments`),
      get("/treatments"),
    ]);
    if (!Array.isArray(patient?.appointments) || !Array.isArray(treatments)) {
      logLoadFailure("Reception booking");
      return FAILED;
    }
    const shown = {
      outcome: /** @type {const} */ ("shown"),
      id,
      today,
      search,
      treatments,
      patientName: `${patient.firstName} ${patient.lastName}`,
      identifiedUntil: patient.identifiedUntil,
      secondsLeft: patient.secondsLeft,
      slots: /** @type {any} */ (null),
      slotsError: "",
    };
    if (!search.treatmentId) return shown;
    try {
      const query = new URLSearchParams(
        Object.entries(search).filter(([, value]) => value),
      );
      shown.slots = await get(`/patients/${id}/slots?${query}`);
      if (Array.isArray(shown.slots?.options)) return shown;
      logLoadFailure("Reception slots");
    } catch (failure) {
      const err = /** @type {any} */ (failure);
      if (err?.status === 403) throw failure;
      logLoadFailure("Reception slots", failure);
      if (
        !isUncertainBackendError(err) &&
        usefulErrorMessage(err.message, err)
      ) {
        return { ...shown, slotsError: err.message };
      }
    }
    return {
      ...shown,
      slots: null,
      slotsError: "No pudimos buscar horarios. Intentá de nuevo.",
    };
  } catch (failure) {
    // The role was checked above: here 403 means no live identification.
    if (/** @type {any} */ (failure)?.status === 403) {
      return { outcome: /** @type {const} */ ("unidentified") };
    }
    logLoadFailure("Reception booking", failure);
    return FAILED;
  }
}

/** @type {import('./$types').Actions} */
export const actions = {
  default: async ({ request, locals, params }) => {
    if (!locals.user || !locals.authToken) throw redirect(303, "/login");
    requireFrontDesk(locals.user);
    const id = parseNumericId(params.id);
    if (!id) throw error(404, "No encontramos esa página.");

    const data = await request.formData();
    const [date, time, dentist] = String(data.get("slot") ?? "").split("|");
    const dentistId = parseNumericId(dentist);
    const treatmentId = parseNumericId(data.get("treatmentId"));
    const channel = String(data.get("channel") ?? "");
    const rejected = { success: false };
    /** @type {Record<string, string>} */
    const fieldErrors = {};
    if (
      !treatmentId ||
      !dentistId ||
      !isValidIsoDate(date) ||
      !TIME.test(time)
    ) {
      fieldErrors.slot = "Elegí un horario.";
    }
    if (channel !== "PHONE" && channel !== "COUNTER") {
      fieldErrors.channel = "Elegí cómo lo pidió.";
    }
    if (Object.keys(fieldErrors).length > 0) {
      // Without JavaScript the page is rebuilt: give back what was right.
      return fail(400, {
        ...rejected,
        fieldErrors,
        ...(fieldErrors.slot ? {} : { slot: `${date}|${time}|${dentistId}` }),
        ...(fieldErrors.channel ? {} : { channel }),
      });
    }

    let booked;
    try {
      booked = await apiFetch(`/api/reception/patients/${id}/appointments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(locals.authToken),
        },
        body: JSON.stringify({
          treatmentId: Number(treatmentId),
          dentistId: Number(dentistId),
          date,
          time,
          channel,
          lateNoticeGiven: data.get("lateNoticeGiven") === "on",
        }),
      });
    } catch (failure) {
      const err = /** @type {any} */ (failure);
      if (isUncertainBackendError(err)) {
        return fail(503, { ...rejected, uncertain: true });
      }
      if (err.status === 403) {
        return fail(403, { ...rejected, unidentified: true });
      }
      if (err.fieldErrors?.lateNoticeGiven) {
        return fail(409, {
          ...rejected,
          noticeSlot: `${date}|${time}|${dentistId}`,
          channel,
          fieldErrors: {
            lateNotice: "Avisale al paciente y marcá la casilla para reservar.",
          },
        });
      }
      // The offered times may be out of date.
      return fail(err.status === 409 ? 409 : 400, {
        ...rejected,
        channel,
        outdated: true,
        fieldErrors: {
          slot: usefulErrorMessage(err.message, err)
            ? err.message
            : "No se pudo reservar.",
        },
      });
    }
    if (!parseNumericId(booked?.id)) {
      return fail(503, { ...rejected, uncertain: true });
    }
    throw redirect(303, `/reception/patients/${id}?booked=${booked.id}`);
  },
};
