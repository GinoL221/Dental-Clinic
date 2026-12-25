const BACKEND_URL =
  (typeof process !== "undefined" && process.env?.BACKEND_URL) ||
  "http://localhost:8080";

/** Default bounded wait (ms) for BFF-to-backend requests. */
export const DEFAULT_TIMEOUT_MS = 10_000;

const HTML_BODY_PATTERN = /^\s*<(!doctype|html)\b/i;

/**
 * @typedef {RequestInit & { timeoutMs?: number }} ApiFetchOptions
 */

/**
 * @param {string} token
 * @returns {{ Authorization: string }}
 */
export function getAuthHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
  };
}

/**
 * Returns true only when the backend affirmatively rejected the session token
 * (401 Unauthorized or 403 Forbidden), never on transient outages or network errors.
 *
 * @param {any} err
 * @returns {boolean}
 */
export function isAuthInvalidError(err) {
  return err?.status === 401 || err?.status === 403;
}

/**
 * Returns true when the backend outcome is unconfirmed (network drop, timeout,
 * malformed body, 5xx, or missing HTTP status).
 *
 * @param {any} err
 * @returns {boolean}
 */
export function isUncertainBackendError(err) {
  if (!err || typeof err !== "object") return true;
  if (
    err.kind === "timeout" ||
    err.kind === "network" ||
    err.kind === "parse"
  ) {
    return true;
  }
  if (typeof err.status === "number") {
    return err.status >= 500;
  }
  return true;
}

/**
 * @param {AbortSignal | null | undefined} callerSignal
 * @param {number} timeoutMs
 * @returns {{ signal?: AbortSignal, timeoutSignal?: AbortSignal }}
 */
function buildRequestSignal(callerSignal, timeoutMs) {
  const hasTimeout =
    typeof timeoutMs === "number" &&
    Number.isFinite(timeoutMs) &&
    timeoutMs > 0 &&
    typeof AbortSignal !== "undefined" &&
    typeof AbortSignal.timeout === "function";

  const timeoutSignal = hasTimeout ? AbortSignal.timeout(timeoutMs) : undefined;

  if (callerSignal && timeoutSignal) {
    if (typeof AbortSignal.any === "function") {
      return {
        signal: AbortSignal.any([callerSignal, timeoutSignal]),
        timeoutSignal,
      };
    }
    return { signal: callerSignal };
  }

  const signal = callerSignal || timeoutSignal;
  return { ...(signal ? { signal } : {}), timeoutSignal };
}

/**
 * @param {any} err
 * @param {AbortSignal | null | undefined} callerSignal
 * @param {AbortSignal | undefined} timeoutSignal
 * @returns {never}
 */
function rethrowClassifiedFetchError(err, callerSignal, timeoutSignal) {
  if (callerSignal?.aborted && !timeoutSignal?.aborted) {
    throw err;
  }
  const timedOut =
    Boolean(timeoutSignal?.aborted) ||
    err?.name === "TimeoutError" ||
    (err?.name === "AbortError" && Boolean(timeoutSignal));

  if (err && typeof err === "object" && Object.isExtensible(err)) {
    err.kind = timedOut ? "timeout" : "network";
    throw err;
  }

  const wrapped = /** @type {any} */ (
    new Error(err instanceof Error ? err.message : String(err), { cause: err })
  );
  wrapped.kind = timedOut ? "timeout" : "network";
  throw wrapped;
}

/**
 * @param {string} endpoint
 * @param {ApiFetchOptions} [options]
 * @returns {Promise<any>}
 */
export async function apiFetch(endpoint, options = {}) {
  const url = `${BACKEND_URL}${endpoint}`;
  const {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal: callerSignal,
    ...fetchOptions
  } = options;
  const { signal, timeoutSignal } = buildRequestSignal(callerSignal, timeoutMs);

  /** @type {Response} */
  let response;
  try {
    response = await fetch(url, {
      ...fetchOptions,
      ...(signal ? { signal } : {}),
    });
  } catch (err) {
    rethrowClassifiedFetchError(err, callerSignal, timeoutSignal);
  }

  const contentType = (
    response.headers.get("content-type") || ""
  ).toLowerCase();
  const isJson =
    contentType.includes("application/json") || contentType.includes("+json");

  if (!response.ok) {
    let rawErrorBody;
    try {
      rawErrorBody = await response.text();
    } catch (err) {
      rethrowClassifiedFetchError(err, callerSignal, timeoutSignal);
    }

    let errorMessage;
    /** @type {any} */
    let errorData;
    if (isJson) {
      try {
        errorData = rawErrorBody ? JSON.parse(rawErrorBody) : {};
      } catch {
        errorData = {};
      }
      errorMessage =
        typeof errorData?.message === "string" ? errorData.message : undefined;
    } else if (rawErrorBody && !HTML_BODY_PATTERN.test(rawErrorBody)) {
      errorMessage = rawErrorBody;
    }
    const error = /** @type {any} */ (
      new Error(errorMessage || `HTTP error! status: ${response.status}`)
    );
    error.kind = "http";
    error.status = response.status;
    error.response = response;
    // Body is parsed once above; expose per-field validation errors so server
    // actions can pass ErrorResponse.fieldErrors through without re-reading it.
    if (errorData?.fieldErrors) {
      error.fieldErrors = errorData.fieldErrors;
    }
    throw error;
  }

  let body;
  try {
    body = await response.text();
  } catch (err) {
    rethrowClassifiedFetchError(err, callerSignal, timeoutSignal);
  }

  if (!body) return null;
  if (!isJson) return body;
  try {
    return JSON.parse(body);
  } catch (error) {
    const parseError = /** @type {any} */ (
      new SyntaxError(
        `Invalid JSON response from ${endpoint}: ${/** @type {Error} */ (error).message}`,
        { cause: error },
      )
    );
    parseError.kind = "parse";
    throw parseError;
  }
}
