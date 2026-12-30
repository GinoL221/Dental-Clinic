import { error, redirect } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders } from "#lib/api.js";
import { resolveMutationError } from "#lib/serverErrors.js";
import { requireSession } from "#lib/sessionGuard.js";
import { parseNumericId } from "#lib/validation/routeId.js";
import { UNCONFIRMED_RESET_MESSAGE } from "./resetMessages.js";

const LOAD_ERROR = "Error al cargar las cuentas de recepción";

/** @param {{ role?: string }} user */
function requireAdmin(user) {
  if (user.role !== "ADMIN") {
    throw error(
      403,
      "No tenés permisos para ver las cuentas de recepción. Solo los administradores pueden acceder a esta página.",
    );
  }
}

/**
 * Only the failure's shape: never the message, token or account data.
 *
 * @param {{ status?: number, kind?: string, name?: string }} failure
 */
function logLoadFailure({ status, kind, name }) {
  // eslint-disable-next-line no-console -- utils/logger-server.js is CommonJS and cannot be imported here.
  console.error("Receptionists list load failed", { status, kind, name });
}

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
  const { user, authToken: token } = requireSession(locals, url);
  requireAdmin(user);
  try {
    const receptionists = await apiFetch("/api/receptionists", {
      headers: getAuthHeaders(token),
    });
    if (Array.isArray(receptionists)) return { receptionists, user };
    logLoadFailure({ kind: "unexpected-body" });
  } catch (failure) {
    // Reported below: a failed load is never shown as an empty list.
    logLoadFailure(/** @type {any} */ (failure) ?? {});
  }
  return { receptionists: [], user, error: LOAD_ERROR };
}

/** @type {import('./$types').Actions} */
export const actions = {
  resetPassword: async ({ request, locals }) => {
    if (!locals.user || !locals.authToken) {
      throw redirect(303, "/login");
    }
    requireAdmin(locals.user);

    const id = parseNumericId((await request.formData()).get("id"));
    if (!id) {
      return {
        success: false,
        error: "Identificador de recepcionista inválido.",
      };
    }

    try {
      const account = await apiFetch(
        `/api/receptionists/${id}/temporary-password`,
        { method: "POST", headers: getAuthHeaders(locals.authToken) },
      );
      // A 2xx without this account's password cannot be shown as done.
      const password = account?.temporaryPassword;
      if (
        typeof password !== "string" ||
        !password ||
        String(account.id) !== id
      ) {
        return { success: false, error: UNCONFIRMED_RESET_MESSAGE };
      }
      return {
        reset: true,
        resetId: id,
        temporaryPassword: password,
        personName: [account.firstName, account.lastName]
          .filter(Boolean)
          .join(" "),
        personEmail: String(account.email ?? ""),
      };
    } catch (failure) {
      return {
        success: false,
        error: resolveMutationError(failure, {
          uncertainMessage: UNCONFIRMED_RESET_MESSAGE,
          fallbackMessage: "No pudimos generar la contraseña nueva.",
        }),
      };
    }
  },
};
