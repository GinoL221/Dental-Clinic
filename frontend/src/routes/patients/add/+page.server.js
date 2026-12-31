import { error, redirect } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders } from "../../../lib/api.js";
import { resolveMutationError } from "../../../lib/serverErrors.js";
import {
  requireClinicRole,
  requireSession,
} from "../../../lib/sessionGuard.js";

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
  const { user } = requireSession(locals, url);
  if (user.role !== "ADMIN") {
    throw error(
      403,
      "No tenés permisos para dar de alta pacientes. Solo los administradores pueden acceder a esta página.",
    );
  }
  return {};
}

/** @type {import('./$types').Actions} */
export const actions = {
  default: async ({ request, locals }) => {
    if (!locals.user || !locals.authToken) {
      throw redirect(303, "/login");
    }
    requireClinicRole(locals.user);

    const token = locals.authToken;
    const data = await request.formData();
    const firstName = String(data.get("firstName") || "");
    const lastName = String(data.get("lastName") || "");
    const email = String(data.get("email") || "");
    const cardIdentity = String(data.get("cardIdentity") || "");
    const phone = String(data.get("phone") || "").trim();
    const street = String(data.get("street") || "");
    const number = String(data.get("number") || "");
    const location = String(data.get("location") || "");
    const province = String(data.get("province") || "");
    const password = String(data.get("password") || "").trim();

    /** @type {Record<string, any>} */
    const patientData = {
      firstName,
      lastName,
      email,
      cardIdentity: cardIdentity ? parseInt(cardIdentity) : null,
      phone,
      admissionDate: new Date().toISOString().split("T")[0],
      ...(password ? { password } : {}),
      address:
        street || number || location || province
          ? {
              street: street || "",
              number: number ? parseInt(number) : 0,
              location: location || "",
              province: province || "",
            }
          : undefined,
    };

    try {
      const created = await apiFetch("/api/patients", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(token),
        },
        body: JSON.stringify(patientData),
      });

      if (
        typeof created?.temporaryPassword === "string" &&
        created.temporaryPassword.length > 0
      ) {
        return {
          created: true,
          temporaryPassword: created.temporaryPassword,
          createdEmail: created.email ?? email,
          createdName: [
            created.firstName ?? firstName,
            created.lastName ?? lastName,
          ]
            .filter(Boolean)
            .join(" "),
        };
      }

      throw redirect(303, "/patients");
    } catch (error) {
      const err = /** @type {any} */ (error);
      if (err.status === 303 || err.status === 302 || err.status === 307) {
        throw err;
      }

      return {
        success: false,
        // A validation 400 carries fieldErrors whose joined message would duplicate
        // what FormCard's list and the inline marks already show — expose the map alone.
        ...(err.fieldErrors && typeof err.fieldErrors === "object"
          ? { fieldErrors: err.fieldErrors }
          : {
              error: resolveMutationError(err, {
                uncertainMessage:
                  "No pudimos confirmar si el paciente se guardó. Revisá la lista de pacientes antes de reintentar; si dejaste la contraseña vacía, verificá el alta porque la clave temporal solo se muestra una vez.",
                fallbackMessage: "Ya existe un paciente con ese DNI o email.",
              }),
            }),
        oldData: {
          firstName,
          lastName,
          email,
          cardIdentity,
          phone,
          street,
          number,
          location,
          province,
        },
      };
    }
  },
};
