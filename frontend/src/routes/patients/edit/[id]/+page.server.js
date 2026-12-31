import { error, redirect } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders } from "../../../../lib/api.js";
import {
  handleLoaderError,
  resolveMutationError,
} from "../../../../lib/serverErrors.js";
import {
  requireClinicRole,
  requireSession,
} from "../../../../lib/sessionGuard.js";
import { parseNumericId } from "../../../../lib/validation/routeId.js";

/** @type {import('./$types').PageServerLoad} */
export async function load({ params, locals, url }) {
  const { user, authToken: token } = requireSession(locals, url);
  if (user.role !== "ADMIN" && user.role !== "PATIENT") {
    throw error(403, "No tenés permisos para editar pacientes.");
  }

  const patientId = parseNumericId(params.id);
  if (!patientId) {
    throw error(400, "Identificador de paciente inválido.");
  }

  try {
    const patient = await apiFetch(`/api/patients/${patientId}`, {
      headers: getAuthHeaders(token),
    });

    return { patient };
  } catch (err) {
    handleLoaderError(err, {
      notFoundMessage: "Paciente no encontrado.",
      forbiddenMessage: "No tenés permisos para editar este paciente.",
      fallbackMessage: "No pudimos cargar los datos del paciente.",
    });
  }
}

/** @type {import('./$types').Actions} */
export const actions = {
  default: async ({ params, request, locals }) => {
    if (!locals.user || !locals.authToken) {
      throw redirect(303, "/login");
    }
    requireClinicRole(locals.user);

    const patientId = parseNumericId(params.id);
    if (!patientId) {
      return {
        success: false,
        error: "Identificador de paciente inválido.",
      };
    }

    const token = locals.authToken;
    const data = await request.formData();
    const firstName = String(data.get("firstName") || "");
    const lastName = String(data.get("lastName") || "");
    const email = String(data.get("email") || "");
    const cardIdentity = String(data.get("cardIdentity") || "");
    const admissionDate = String(data.get("admissionDate") || "");
    const phone = String(data.get("phone") || "").trim();
    const street = String(data.get("street") || "");
    const number = String(data.get("number") || "");
    const location = String(data.get("location") || "");
    const province = String(data.get("province") || "");

    const patientData = {
      firstName,
      lastName,
      email,
      cardIdentity: cardIdentity ? parseInt(cardIdentity) : null,
      admissionDate,
      // Blank keeps the stored phone: the API never clears it.
      phone,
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
      await apiFetch(`/api/patients/${patientId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(token),
        },
        body: JSON.stringify(patientData),
      });

      throw redirect(
        303,
        locals.user.role === "PATIENT"
          ? `/patients/edit/${patientId}?saved=true`
          : "/patients",
      );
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
                  "No pudimos confirmar si los cambios del paciente se guardaron. Revisá la lista de pacientes antes de volver a intentarlo.",
                fallbackMessage: "Error al actualizar el paciente.",
              }),
            }),
        oldData: {
          firstName,
          lastName,
          email,
          cardIdentity,
          admissionDate,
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
