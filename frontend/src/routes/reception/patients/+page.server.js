import { loadFrontDesk, readFrontDeskForm } from "#lib/server/frontDesk.js";
import { isUncertainBackendError } from "#lib/api.js";
import { parseDni } from "#lib/validation/dni.js";
import { tooManyAttemptsMessage } from "#lib/utils/frontDeskMessages.js";

const INVALID_MESSAGE =
  "Buscá por DNI, o por nombre y apellido con al menos 2 caracteres cada uno";
const FAILED_MESSAGE =
  "No pudimos hacer la búsqueda. Intentá de nuevo en unos segundos.";

/** @type {import('./$types').PageServerLoad} */
export const load = loadFrontDesk;

/**
 * @param {Record<string, string>} typed
 * @returns {Record<string, unknown> | null}
 */
function criteria(typed) {
  if ("cardIdentity" in typed) {
    const cardIdentity = parseDni(typed.cardIdentity);
    return cardIdentity === null ? null : { cardIdentity };
  }
  const firstName = (typed.firstName ?? "").trim();
  const lastName = (typed.lastName ?? "").trim();
  return firstName.length >= 2 && lastName.length >= 2
    ? { firstName, lastName }
    : null;
}

/** @type {import('./$types').Actions} */
export const actions = {
  default: async (event) => {
    const { typed, send } = await readFrontDeskForm(event, [
      "cardIdentity",
      "firstName",
      "lastName",
    ]);
    const body = criteria(typed);
    const invalid = (/** @type {string} */ error) => ({
      success: false,
      invalid: true,
      error,
      oldData: typed,
    });
    const failed = { success: false, error: FAILED_MESSAGE, oldData: typed };
    if (!body) return invalid(INVALID_MESSAGE);

    try {
      const answer = await send("/search", body);
      if (!Array.isArray(answer?.results)) return failed;
      return {
        searched: true,
        results: answer.results.map((/** @type {any} */ patient) => ({
          id: patient.id,
          firstName: patient.firstName,
          lastName: patient.lastName,
          maskedCardIdentity: patient.maskedCardIdentity,
          phoneMissing: Boolean(patient.phoneMissing),
        })),
        hasMore: Boolean(answer.hasMore),
        oldData: typed,
      };
    } catch (failure) {
      const err = /** @type {any} */ (failure);
      if (err.status === 429) {
        return {
          success: false,
          throttled: true,
          error: tooManyAttemptsMessage(err),
          oldData: typed,
        };
      }
      if (err.status === 400 && !isUncertainBackendError(err)) {
        return invalid(err.message || INVALID_MESSAGE);
      }
      return failed;
    }
  },
};
