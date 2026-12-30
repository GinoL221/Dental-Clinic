import { apiFetch } from "../api.js";

/**
 * @typedef {{ demoMode: boolean, demoResetEnabled: boolean, appointmentReasons: string[] }} DemoConfig
 */

/** One backend read per request, shared by every loader and action. */
const byRequest = new WeakMap();

/**
 * @param {any} payload
 * @returns {DemoConfig | null}
 */
function parseDemoConfig(payload) {
  const { demoMode, demoResetEnabled, appointmentReasons } = payload || {};
  if (
    typeof demoMode !== "boolean" ||
    typeof demoResetEnabled !== "boolean" ||
    !Array.isArray(appointmentReasons) ||
    !appointmentReasons.every((reason) => typeof reason === "string")
  ) {
    return null;
  }
  return { demoMode, demoResetEnabled, appointmentReasons };
}

/** @returns {Promise<DemoConfig | null>} */
async function fetchDemoConfig() {
  try {
    // Short wait: every page asks, and an unknown answer has a safe fallback.
    return parseDemoConfig(
      await apiFetch("/api/auth/demo-config", { timeoutMs: 3000 }),
    );
  } catch {
    return null;
  }
}

/**
 * Effective demo configuration reported by the backend; `null` when unknown,
 * which callers must not treat as normal mode.
 *
 * @param {Record<string, any> | null | undefined} locals
 * @returns {Promise<DemoConfig | null>}
 */
export function getDemoConfig(locals) {
  if (locals?.backendUnavailable) return Promise.resolve(null);
  if (!locals) return fetchDemoConfig();
  let pending = byRequest.get(locals);
  if (!pending) {
    pending = fetchDemoConfig();
    byRequest.set(locals, pending);
  }
  return pending;
}
