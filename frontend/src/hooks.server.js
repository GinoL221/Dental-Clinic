import { redirect } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders, isAuthInvalidError } from "./lib/api.js";
import { BACKEND_UNAVAILABLE_MESSAGE } from "./lib/sessionGuard.js";
import {
  buildLoginRedirectUrl,
  sanitizeRedirectTarget,
} from "./lib/validation/redirectTo.js";

const guardedPrefixes = [
  "/dashboard",
  "/patients",
  "/dentists",
  "/appointments",
  "/reception",
  "/receptionists",
  "/treatments",
  "/users/change-password",
];

/**
 * Validates that `/api/auth/me` returned a real session profile object (failing
 * closed against empty 200/204 responses or proxy HTML pages).
 * @param {unknown} payload
 * @returns {boolean}
 */
function isValidSessionProfile(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return false;
  }
  const candidate = /** @type {Record<string, unknown>} */ (payload);
  return typeof candidate.role === "string" && candidate.role.trim().length > 0;
}

/**
 * Applies defensive HTTP security headers to SvelteKit SSR responses.
 * @param {Response} response
 * @param {import('@sveltejs/kit').RequestEvent} event
 * @param {boolean} isGuarded
 * @returns {Response}
 */
function applySecurityHeaders(response, event, isGuarded) {
  if (
    !response ||
    !response.headers ||
    typeof response.headers.set !== "function"
  ) {
    return response;
  }
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  if (event.url?.protocol === "https:") {
    response.headers.set(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    );
  }
  if (
    isGuarded ||
    Boolean(event.locals?.user) ||
    Boolean(event.locals?.backendUnavailable)
  ) {
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}

/** @type {import('@sveltejs/kit/hooks').Handle} */
export async function handle({ event, resolve }) {
  const token = event.cookies.get("authToken");
  const isGuarded = guardedPrefixes.some((prefix) =>
    event.url.pathname.startsWith(prefix),
  );
  event.locals.backendUnavailable = false;

  if (!token) {
    event.locals.user = null;
    event.locals.authToken = null;
    if (isGuarded) {
      throw redirect(303, buildLoginRedirectUrl(event.url));
    }
    const response = await resolve(event);
    return applySecurityHeaders(response, event, isGuarded);
  }

  try {
    const user = await apiFetch("/api/auth/me", {
      headers: getAuthHeaders(token),
    });

    if (!isValidSessionProfile(user)) {
      const invalidProfile = /** @type {any} */ (
        new SyntaxError("Invalid session profile payload from /api/auth/me")
      );
      invalidProfile.kind = "parse";
      throw invalidProfile;
    }

    event.locals.user = user;
    event.locals.authToken = token;
  } catch (err) {
    event.locals.user = null;
    event.locals.authToken = null;

    if (isAuthInvalidError(err)) {
      event.cookies.delete("authToken", { path: "/" });
      event.cookies.delete("userRole", { path: "/" });
      event.cookies.delete("userEmail", { path: "/" });

      if (isGuarded) {
        throw redirect(303, buildLoginRedirectUrl(event.url));
      }
    } else {
      // Transient backend outage (5xx, timeout, network, parse): an outage is
      // not a logout — preserve session cookies and degrade cleanly.
      event.locals.backendUnavailable = true;
      const method = (event.request?.method || "GET").toUpperCase();
      if (isGuarded && method !== "GET" && method !== "HEAD") {
        // Fail closed on guarded non-GET requests (e.g. form actions) with all
        // security headers attached, without clearing cookies.
        const response = new Response(
          JSON.stringify({ message: BACKEND_UNAVAILABLE_MESSAGE }),
          {
            status: 503,
            headers: { "Content-Type": "application/json" },
          },
        );
        return applySecurityHeaders(response, event, isGuarded);
      }
      // For guarded GET/HEAD requests, leaf `+page.server.js` loaders call
      // `requireSession(locals, url)` which throws error(503) inside
      // resolve(event) so `+error.svelte` renders AND applySecurityHeaders
      // runs on the resulting 503 Response.
    }
  }

  if (
    event.locals.user?.mustChangePassword &&
    !event.url.pathname.startsWith("/users/change-password") &&
    !event.url.pathname.startsWith("/users/logout") &&
    !event.url.pathname.startsWith("/api/")
  ) {
    if (event.url.search) {
      const target = sanitizeRedirectTarget(
        `${event.url.pathname}${event.url.search}`,
      );
      if (target) {
        throw redirect(
          303,
          `/users/change-password?redirectTo=${encodeURIComponent(target)}`,
        );
      }
    }
    throw redirect(303, "/users/change-password");
  }

  const response = await resolve(event);
  return applySecurityHeaders(response, event, isGuarded);
}
