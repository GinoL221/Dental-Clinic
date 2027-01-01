import { loadFrontDesk, readFrontDeskForm } from "#lib/server/frontDesk.js";
import { parseDni } from "#lib/validation/dni.js";
import { tooManyAttemptsMessage } from "#lib/utils/frontDeskMessages.js";

const MISMATCH_MESSAGE = "No pudimos confirmar la identidad con esos datos";
const FAILED_MESSAGE =
  "No pudimos verificar la identidad. Intentá de nuevo en unos segundos.";

/** @type {import('./$types').PageServerLoad} */
export const load = loadFrontDesk;

/** @type {import('./$types').Actions} */
export const actions = {
  default: async (event) => {
    const { typed, send } = await readFrontDeskForm(event, [
      "firstName",
      "lastName",
      "cardIdentity",
      "email",
    ]);
    const cardIdentity = parseDni(typed.cardIdentity ?? "");
    if (cardIdentity === null) {
      return {
        success: false,
        fieldErrors: { cardIdentity: "El DNI debe ser un número positivo" },
        oldData: typed,
      };
    }
    const failed = { success: false, error: FAILED_MESSAGE, oldData: typed };

    try {
      const patient = await send("/identify", { ...typed, cardIdentity });
      if (!patient?.maskedCardIdentity) return failed;
      return {
        identified: true,
        patient: {
          id: patient.id,
          firstName: patient.firstName,
          lastName: patient.lastName,
          maskedCardIdentity: patient.maskedCardIdentity,
          phone: patient.phone ?? null,
        },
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
      if (err.status === 404) {
        return {
          success: false,
          mismatch: true,
          error: MISMATCH_MESSAGE,
          oldData: typed,
        };
      }
      if (err.status === 400 && err.fieldErrors) {
        return {
          success: false,
          fieldErrors: err.fieldErrors,
          oldData: typed,
        };
      }
      return failed;
    }
  },
};
