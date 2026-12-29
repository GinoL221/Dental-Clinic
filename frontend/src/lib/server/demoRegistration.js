import { redirect } from "@sveltejs/kit";
import { apiFetch } from "../api.js";
import { getBffAuthHeaders } from "../bffHeaders.js";
import { resolveMutationError } from "../serverErrors.js";
import {
  isAllowedRedirectForRole,
  sanitizeRedirectTarget,
} from "../validation/redirectTo.js";
import { setSessionCookies } from "./sessionCookies.js";

const UNCERTAIN_MESSAGE =
  "No pudimos confirmar si se creó la cuenta de prueba. Sus datos no se pueden recuperar; si querés seguir, generá una cuenta nueva.";

/** @param {string} message */
function failure(message) {
  return { success: false, errors: { general: { msg: message } } };
}

/** @param {any} response */
function isDemoSession(response) {
  return (
    response?.role === "PATIENT" &&
    [response.token, response.email, response.password].every(
      (value) => typeof value === "string" && value !== "",
    )
  );
}

/**
 * Creates a server-generated patient. Nothing typed by the visitor is sent.
 *
 * @param {object} context
 * @param {any} context.event SvelteKit request event
 * @param {string | null} context.redirectTo sanitized continuation
 */
export async function registerDemoPatient({ event, redirectTo }) {
  const { locals, cookies, url, getClientAddress, setHeaders } = event;
  const continueTo =
    redirectTo && isAllowedRedirectForRole(redirectTo, "PATIENT")
      ? sanitizeRedirectTarget(redirectTo) || "/"
      : "/";

  // A re-sent form after a success must not create a second account.
  if (locals?.user) {
    throw redirect(303, continueTo);
  }

  setHeaders({ "cache-control": "private, no-store" });

  let response;
  try {
    response = await apiFetch("/api/auth/register/demo", {
      method: "POST",
      headers: getBffAuthHeaders(getClientAddress),
    });
  } catch (err) {
    return failure(
      resolveMutationError(err, {
        uncertainMessage: UNCERTAIN_MESSAGE,
        fallbackMessage: "No pudimos crear la cuenta de prueba.",
      }),
    );
  }

  if (!isDemoSession(response)) {
    return failure(UNCERTAIN_MESSAGE);
  }

  setSessionCookies(cookies, url, response);
  return {
    success: true,
    demoAccount: { email: response.email, password: response.password },
    continueTo,
  };
}
