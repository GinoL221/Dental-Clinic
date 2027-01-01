import { redirect } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders } from "#lib/api.js";
import { logLoadFailure } from "#lib/server/logLoadFailure.js";
import { requireFrontDesk, requireSession } from "#lib/sessionGuard.js";
import { getClinicTodayIso, isValidIsoDate } from "#lib/utils/clinicClock.js";

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
  const { user, authToken } = requireSession(locals, url);
  requireFrontDesk(user);

  const today = getClinicTodayIso();
  const asked = url.searchParams.get("date");
  // An old link, a past day or today itself open the agenda of today.
  if (asked !== null && (!isValidIsoDate(asked) || asked <= today)) {
    throw redirect(303, "/reception");
  }
  const date = asked ?? today;

  try {
    const agenda = await apiFetch(`/api/reception/agenda?date=${date}`, {
      headers: getAuthHeaders(authToken),
    });
    if (Array.isArray(agenda?.appointments)) {
      return { today, date, appointments: agenda.appointments };
    }
    logLoadFailure("Reception agenda");
  } catch (failure) {
    // Shown as a failed load, never as a free day.
    logLoadFailure("Reception agenda", failure);
  }
  return { today, date, appointments: null };
}
