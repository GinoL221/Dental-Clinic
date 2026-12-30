import { redirect } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders } from "../../../lib/api.js";

/** @type {import('./$types').PageServerLoad} */
export function load() {
  throw redirect(303, "/");
}

/** @type {import('./$types').Actions} */
export const actions = {
  default: async ({ cookies, locals, url }) => {
    const token = locals.authToken || cookies.get("authToken");
    if (token) {
      try {
        await apiFetch("/api/auth/logout", {
          method: "POST",
          headers: getAuthHeaders(token),
        });
      } catch {
        // Always clear browser cookies even if token already expired or backend is unreachable.
      }
    }
    // Match login: WebKit ignores Secure deletion cookies on HTTP loopback.
    const options = { path: "/", secure: url.protocol === "https:" };
    cookies.delete("authToken", options);
    cookies.delete("userRole", options);
    cookies.delete("userEmail", options);
    throw redirect(303, "/");
  },
};
