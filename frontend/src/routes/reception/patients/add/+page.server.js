import { loadFrontDesk, readFrontDeskForm } from "#lib/server/frontDesk.js";
import { isUncertainBackendError } from "#lib/api.js";
import { parseDni } from "#lib/validation/dni.js";
import { UNCONFIRMED_REGISTRATION_MESSAGE } from "#lib/utils/frontDeskMessages.js";

const CONFLICT_MESSAGE =
  "No se puede completar el alta con estos datos. Derivá a administración";

/** @type {import('./$types').PageServerLoad} */
export const load = loadFrontDesk;

/**
 * The address is optional; once any part is filled the API asks for all of it.
 *
 * @param {Record<string, string>} typed
 */
function addressOf(typed) {
  const { street = "", number = "", location = "", province = "" } = typed;
  if (![street, number, location, province].some((part) => part.trim())) {
    return undefined;
  }
  // Text that is not a whole number goes as 0, which the API rejects.
  const digits = number.trim();
  return {
    street,
    number: digits ? (/^\d{1,9}$/.test(digits) ? Number(digits) : 0) : null,
    location,
    province,
  };
}

/** @type {import('./$types').Actions} */
export const actions = {
  default: async (event) => {
    const { typed, send } = await readFrontDeskForm(event, [
      "cardIdentity",
      "firstName",
      "lastName",
      "email",
      "phone",
      "street",
      "number",
      "location",
      "province",
    ]);
    const cardIdentity = parseDni(typed.cardIdentity ?? "");
    if (cardIdentity === null) {
      return {
        success: false,
        fieldErrors: { cardIdentity: "El DNI debe ser un número positivo" },
        oldData: typed,
      };
    }
    const unconfirmed = {
      success: false,
      uncertain: true,
      error: UNCONFIRMED_REGISTRATION_MESSAGE,
      oldData: typed,
    };

    try {
      const created = await send("", {
        firstName: typed.firstName,
        lastName: typed.lastName,
        cardIdentity,
        email: typed.email,
        phone: (typed.phone ?? "").trim(),
        address: addressOf(typed),
      });
      // A 2xx without the password cannot be shown as a finished registration.
      const password = created?.temporaryPassword;
      if (typeof password !== "string" || !password) return unconfirmed;
      return {
        created: true,
        temporaryPassword: password,
        createdEmail: created.email ?? typed.email,
        createdName: `${created.firstName ?? typed.firstName} ${
          created.lastName ?? typed.lastName
        }`,
      };
    } catch (failure) {
      const err = /** @type {any} */ (failure);
      if (isUncertainBackendError(err)) return unconfirmed;
      if (err.fieldErrors) {
        return {
          success: false,
          fieldErrors: err.fieldErrors,
          oldData: typed,
        };
      }
      return {
        success: false,
        error:
          err.status === 409
            ? CONFLICT_MESSAGE
            : "No pudimos registrar al paciente.",
        oldData: typed,
      };
    }
  },
};
