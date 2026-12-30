// @ts-nocheck
import { fail, redirect } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders, isUncertainBackendError } from "#lib/api.js";
import { getBffAuthHeaders } from "#lib/bffHeaders.js";
import { resolveMutationError } from "#lib/serverErrors.js";
import { requireSession } from "#lib/sessionGuard.js";
import {
  isAllowedRedirectForRole,
  sanitizeRedirectTarget,
} from "#lib/validation/redirectTo.js";

/**
 * True when a sanitized target leads back to this form. Compares the decoded
 * pathname, ignoring query and trailing slashes.
 *
 * @param {string} target
 * @returns {boolean}
 */
function isChangePasswordTarget(target) {
  let pathname = target.split(/[?#]/)[0];
  try {
    pathname = decodeURI(pathname);
  } catch {
    return false;
  }
  return (
    pathname.toLowerCase().replace(/\/+$/, "") === "/users/change-password"
  );
}

/** @type {Record<string, string>} */
const HOME_AFTER_CHANGE = {
  ADMIN: "/dashboard",
  DENTIST: "/appointments",
  PATIENT: "/appointments",
  RECEPTIONIST: "/reception",
};

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
  const { user } = requireSession(locals, url);

  return {
    user,
  };
}

/** @type {import('./$types').Actions} */
export const actions = {
  default: async ({ request, locals, cookies, url, getClientAddress }) => {
    if (!locals.user || !locals.authToken) {
      throw redirect(303, "/login");
    }

    const token = locals.authToken;
    const data = await request.formData();
    const rawRedirect = String(
      data.get("redirectTo") || url?.searchParams?.get("redirectTo") || "",
    );
    const sanitized = sanitizeRedirectTarget(rawRedirect);
    const safeRedirect =
      sanitized && !isChangePasswordTarget(sanitized) ? sanitized : null;
    const currentPassword = String(data.get("currentPassword") || "");
    const newPassword = String(data.get("newPassword") || "");
    const confirmPassword = String(data.get("confirmPassword") || "");

    if (!currentPassword) {
      return fail(400, {
        error: "Tenés que ingresar tu contraseña actual o temporal.",
      });
    }

    if (!newPassword || newPassword.length < 6) {
      return fail(400, {
        error: "La nueva contraseña debe tener al menos 6 caracteres.",
      });
    }

    if (newPassword !== confirmPassword) {
      return fail(400, {
        error: "La nueva contraseña y su confirmación no coinciden.",
      });
    }

    if (newPassword === currentPassword) {
      return fail(400, {
        error: "La nueva contraseña debe ser diferente a la contraseña actual.",
      });
    }

    try {
      await apiFetch("/api/auth/change-password", {
        method: "POST",
        headers: {
          ...getBffAuthHeaders(getClientAddress),
          ...getAuthHeaders(token),
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      // Backend revokes the previous JWT via tokenVersion++ on password change;
      // issue a fresh token for the current session or force clean re-login.
      let rotated = false;
      if (locals.user.email) {
        try {
          const loginResponse = await apiFetch("/api/auth/login", {
            method: "POST",
            headers: getBffAuthHeaders(getClientAddress),
            body: JSON.stringify({
              email: locals.user.email,
              password: newPassword,
            }),
          });
          if (loginResponse?.token) {
            const cookieOptions = {
              path: "/",
              httpOnly: true,
              maxAge: 36000,
              sameSite: "lax",
              secure: url.protocol === "https:",
            };
            cookies.set("authToken", loginResponse.token, cookieOptions);
            cookies.set(
              "userRole",
              loginResponse.role || locals.user.role,
              cookieOptions,
            );
            cookies.set("userEmail", locals.user.email, cookieOptions);
            rotated = true;
          }
        } catch {
          rotated = false;
        }
      }

      if (!rotated) {
        cookies.delete("authToken", { path: "/" });
        cookies.delete("userRole", { path: "/" });
        cookies.delete("userEmail", { path: "/" });
        const loginTarget = safeRedirect
          ? `/login?passwordChanged=true&redirectTo=${encodeURIComponent(safeRedirect)}`
          : "/login?passwordChanged=true";
        throw redirect(303, loginTarget);
      }

      const target =
        safeRedirect && isAllowedRedirectForRole(safeRedirect, locals.user.role)
          ? safeRedirect
          : (HOME_AFTER_CHANGE[locals.user.role] ?? "/");
      throw redirect(303, target);
    } catch (error) {
      const err = /** @type {any} */ (error);
      if (err.status === 303 || err.status === 302 || err.status === 307) {
        throw err;
      }

      const uncertain = isUncertainBackendError(err);
      const status = uncertain ? 503 : err.status === 429 ? 429 : 400;
      return fail(status, {
        error: resolveMutationError(err, {
          uncertainMessage:
            "No pudimos confirmar si la contraseña se actualizó. Probá iniciar sesión o recargá antes de volver a intentarlo.",
          fallbackMessage:
            "No se pudo cambiar la contraseña. Verificá que la clave actual sea correcta.",
        }),
      });
    }
  },
};
