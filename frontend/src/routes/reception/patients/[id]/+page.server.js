import { error } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders } from "#lib/api.js";
import { logLoadFailure } from "#lib/server/logLoadFailure.js";
import { requireFrontDesk, requireSession } from "#lib/sessionGuard.js";
import { parseNumericId } from "#lib/validation/routeId.js";

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url, params }) {
  const { user, authToken } = requireSession(locals, url);
  requireFrontDesk(user);
  const id = parseNumericId(params.id);
  if (!id) throw error(404, "No encontramos esa página.");

  try {
    const answer = await apiFetch(
      `/api/reception/patients/${id}/appointments`,
      {
        headers: getAuthHeaders(authToken),
      },
    );
    if (Array.isArray(answer?.appointments)) {
      return {
        outcome: /** @type {const} */ ("shown"),
        id,
        patient: {
          name: `${answer.firstName} ${answer.lastName}`,
          maskedCardIdentity: answer.maskedCardIdentity,
        },
        identifiedUntil: answer.identifiedUntil,
        secondsLeft: answer.secondsLeft,
        appointments: answer.appointments,
      };
    }
    logLoadFailure("Reception patient");
  } catch (failure) {
    // The role was checked above: here 403 means no live identification.
    if (/** @type {any} */ (failure)?.status === 403) {
      return { outcome: /** @type {const} */ ("unidentified") };
    }
    logLoadFailure("Reception patient", failure);
  }
  return { outcome: /** @type {const} */ ("failed") };
}
