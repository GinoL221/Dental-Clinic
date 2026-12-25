import { error } from "@sveltejs/kit";
import { isUncertainBackendError } from "./api.js";
import { BACKEND_UNAVAILABLE_MESSAGE } from "./sessionGuard.js";
import { usefulErrorMessage } from "./utils/formatters.js";

/**
 * Resolves a safe, honest Spanish user-facing error message for BFF mutations.
 * Never collapses 5xx/network/timeout/parse faults into 409/400 business copy
 * and never leaks raw runtime exceptions (`fetch failed`, `SyntaxError`, HTML).
 *
 * @param {unknown} err
 * @param {{ uncertainMessage: string, fallbackMessage: string }} messages
 * @returns {string}
 */
export function resolveMutationError(
  err,
  { uncertainMessage, fallbackMessage },
) {
  if (isUncertainBackendError(err)) {
    return uncertainMessage;
  }
  const message = /** @type {any} */ (err)?.message;
  return usefulErrorMessage(message, err) ? message : fallbackMessage;
}

/**
 * Translates an `apiFetch` failure inside a leaf `+page.server.js` loader into
 * an intentional SvelteKit `HttpError` (404/403/400 with safe copy, or 503 with
 * recovery copy for backend outages), preventing bare unhandled 500 crashes.
 *
 * @param {unknown} err
 * @param {{ notFoundMessage?: string, forbiddenMessage?: string, fallbackMessage?: string }} [messages]
 * @returns {never}
 */
export function handleLoaderError(err, messages = {}) {
  const e = /** @type {any} */ (err);
  if (e?.status === 404) {
    const msg = usefulErrorMessage(e.message, e)
      ? e.message
      : messages.notFoundMessage || "Registro no encontrado.";
    throw error(404, msg);
  }
  if (e?.status === 403) {
    const msg = usefulErrorMessage(e.message, e)
      ? e.message
      : messages.forbiddenMessage ||
        "No tenés permisos para acceder a este contenido.";
    throw error(403, msg);
  }
  if (e?.status === 400) {
    const msg = usefulErrorMessage(e.message, e)
      ? e.message
      : messages.fallbackMessage || "Los datos solicitados no son válidos.";
    throw error(400, msg);
  }
  throw error(503, BACKEND_UNAVAILABLE_MESSAGE);
}
