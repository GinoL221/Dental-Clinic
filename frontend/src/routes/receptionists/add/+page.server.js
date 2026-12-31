import { error, redirect } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders } from "#lib/api.js";
import { resolveMutationError } from "#lib/serverErrors.js";
import { requireSession } from "#lib/sessionGuard.js";

const UNCONFIRMED_MESSAGE =
  "No pudimos confirmar si la cuenta se creó. Revisá la lista de recepción antes de reintentar; si ya figura, generá una contraseña nueva desde ahí.";

/** @param {{ role?: string }} user */
function requireAdmin(user) {
  if (user.role !== "ADMIN") {
    throw error(
      403,
      "No tenés permisos para crear cuentas de recepción. Solo los administradores pueden acceder a esta página.",
    );
  }
}

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
  requireAdmin(requireSession(locals, url).user);
  return {};
}

/** @type {import('./$types').Actions} */
export const actions = {
  default: async ({ request, locals }) => {
    if (!locals.user || !locals.authToken) {
      throw redirect(303, "/login");
    }
    requireAdmin(locals.user);

    const data = await request.formData();
    const fields = {
      firstName: String(data.get("firstName") || ""),
      lastName: String(data.get("lastName") || ""),
      email: String(data.get("email") || ""),
    };

    try {
      const created = await apiFetch("/api/receptionists", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(locals.authToken),
        },
        body: JSON.stringify(fields),
      });

      // A 2xx without the password cannot be shown as a finished creation.
      const password = created?.temporaryPassword;
      if (typeof password !== "string" || !password) {
        return { success: false, error: UNCONFIRMED_MESSAGE, oldData: fields };
      }

      return {
        created: true,
        temporaryPassword: password,
        createdEmail: created.email ?? fields.email,
        createdName: [
          created.firstName ?? fields.firstName,
          created.lastName ?? fields.lastName,
        ]
          .filter(Boolean)
          .join(" "),
      };
    } catch (failure) {
      const err = /** @type {any} */ (failure);
      return {
        success: false,
        // A validation 400 carries fieldErrors whose joined message would duplicate
        // what FormCard's list and the inline marks already show — expose the map alone.
        ...(err.fieldErrors && typeof err.fieldErrors === "object"
          ? { fieldErrors: err.fieldErrors }
          : {
              error: resolveMutationError(err, {
                uncertainMessage: UNCONFIRMED_MESSAGE,
                fallbackMessage: "No pudimos crear la cuenta.",
              }),
            }),
        oldData: fields,
      };
    }
  },
};
