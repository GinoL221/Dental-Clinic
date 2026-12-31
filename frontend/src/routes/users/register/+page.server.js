import { redirect } from "@sveltejs/kit";
import { apiFetch } from "../../../lib/api.js";
import { getBffAuthHeaders } from "../../../lib/bffHeaders.js";
import { getDemoConfig } from "../../../lib/server/demoConfig.js";
import { registerDemoPatient } from "../../../lib/server/demoRegistration.js";
import { resolveMutationError } from "../../../lib/serverErrors.js";
import { sanitizeRedirectTarget } from "../../../lib/validation/redirectTo.js";

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
  if (locals.user) {
    throw redirect(303, "/");
  }
  return {};
}

/** @type {import('./$types').Actions} */
export const actions = {
  default: async (event) => {
    const { request, url, getClientAddress, locals } = event;
    const data = await request.formData();
    const rawRedirect = String(
      data.get("redirectTo") || url?.searchParams?.get("redirectTo") || "",
    );
    const safeRedirect = sanitizeRedirectTarget(rawRedirect);
    const demo = await getDemoConfig(locals);

    // The mode decides, not the submitted fields: in demo mode they are ignored.
    if (demo?.demoMode) {
      return registerDemoPatient({ event, redirectTo: safeRedirect });
    }
    if (demo && data.get("demo")) {
      return {
        success: false,
        errors: {
          general: {
            msg: "El modo demo ya no está disponible. Recargá la página.",
          },
        },
      };
    }

    const firstName = data.get("firstName");
    const lastName = data.get("lastName");
    const email = data.get("email");
    const password = data.get("password");
    const cardIdentity = data.get("cardIdentity");
    const phone = String(data.get("phone") || "").trim();
    const admissionDate = data.get("admissionDate");
    const street = data.get("street");
    const number = data.get("number");
    const location = data.get("location");
    const province = data.get("province");
    const role = data.get("role") || "PATIENT";
    const confirmPassword = data.get("confirmPassword");

    const oldData = {
      firstName,
      lastName,
      email,
      role,
      cardIdentity: cardIdentity || "",
      phone,
      street: street || "",
      number: number || "",
      location: location || "",
      province: province || "",
    };

    if (!demo) {
      return {
        success: false,
        errors: {
          general: {
            msg: "No pudimos comprobar la configuración del sitio y no enviamos tus datos. Intentá nuevamente en unos segundos.",
          },
        },
        oldData,
      };
    }

    if (confirmPassword !== password) {
      return {
        success: false,
        errors: {
          general: { msg: "Las contraseñas no coinciden" },
        },
        oldData,
      };
    }

    // Prepare userData object matching backend requirements
    /** @type {any} */
    const userData = {
      firstName,
      lastName,
      email,
      password,
      role,
    };

    if (cardIdentity) userData.cardIdentity = parseInt(String(cardIdentity));
    if (phone) userData.phone = phone;
    if (admissionDate) userData.admissionDate = admissionDate;

    const hasAddressData = street || number || location || province;
    if (hasAddressData) {
      userData.address = {
        street: street || "",
        number: number ? parseInt(String(number)) : 0,
        location: location || "",
        province: province || "",
      };
    }

    try {
      await apiFetch("/api/auth/register", {
        method: "POST",
        headers: getBffAuthHeaders(getClientAddress),
        body: JSON.stringify(userData),
      });

      const loginTarget = safeRedirect
        ? `/login?registered=true&redirectTo=${encodeURIComponent(safeRedirect)}`
        : "/login?registered=true";
      throw redirect(303, loginTarget);
    } catch (error) {
      const err = /** @type {any} */ (error);
      if (err.status === 303 || err.status === 302 || err.status === 307) {
        throw error;
      }

      const errorMessage = resolveMutationError(err, {
        uncertainMessage:
          "No pudimos confirmar si la cuenta se registró. Probá iniciar sesión o verificá antes de volver a registrarte.",
        fallbackMessage: "Error al registrar usuario",
      });

      return {
        success: false,
        errors: {
          general: { msg: errorMessage },
        },
        oldData,
      };
    }
  },
};
