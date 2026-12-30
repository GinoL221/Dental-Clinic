import { error, redirect } from "@sveltejs/kit";
import {
  apiFetch,
  getAuthHeaders,
  isUncertainBackendError,
} from "../../../../lib/api.js";
import {
  handleLoaderError,
  resolveMutationError,
} from "../../../../lib/serverErrors.js";
import {
  requireClinicRole,
  requireSession,
} from "../../../../lib/sessionGuard.js";
import { parseNumericId } from "../../../../lib/validation/routeId.js";

/**
 * Resolves a safe user-facing error message for specialty actions.
 * @param {unknown} err
 * @param {string} uncertainMessage
 * @param {string} fallback
 */
function specialtyErrorFrom(err, uncertainMessage, fallback) {
  return resolveMutationError(err, {
    uncertainMessage,
    fallbackMessage: fallback,
  });
}

/** @type {import('./$types').PageServerLoad} */
export async function load({ params, locals, url }) {
  const { user, authToken: token } = requireSession(locals, url);
  requireClinicRole(user);

  const dentistId = parseNumericId(params.id);
  if (!dentistId) {
    throw error(400, "Identificador de odontólogo inválido.");
  }

  const headers = getAuthHeaders(token);
  let specialtiesFailed = false;
  try {
    const [dentist, specialties] = await Promise.all([
      apiFetch(`/api/dentists/${dentistId}`, { headers }),
      apiFetch("/api/specialties", { headers }).catch(() => {
        specialtiesFailed = true;
        return [];
      }),
    ]);

    return {
      dentist,
      specialties: Array.isArray(specialties) ? specialties : [],
      user,
      ...(specialtiesFailed
        ? {
            specialtiesWarning:
              "No pudimos cargar el catálogo de especialidades en este momento.",
          }
        : {}),
    };
  } catch (err) {
    handleLoaderError(err, {
      notFoundMessage: "Odontólogo no encontrado.",
      forbiddenMessage: "No tenés permisos para editar este odontólogo.",
      fallbackMessage: "No pudimos cargar los datos del odontólogo.",
    });
  }
}

/** @type {import('./$types').Actions} */
export const actions = {
  update: async ({ params, request, locals }) => {
    if (!locals.user || !locals.authToken) {
      throw redirect(303, "/login");
    }
    requireClinicRole(locals.user);

    const dentistId = parseNumericId(params.id);
    if (!dentistId) {
      return {
        success: false,
        error: "Identificador de odontólogo inválido.",
      };
    }

    const token = locals.authToken;
    const data = await request.formData();
    const firstName = String(data.get("firstName") || "");
    const lastName = String(data.get("lastName") || "");
    const email = String(data.get("email") || "");
    const registrationNumber = String(data.get("registrationNumber") || "");

    const dentistData = {
      firstName,
      lastName,
      email,
      registrationNumber,
    };

    try {
      await apiFetch(`/api/dentists/${dentistId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(token),
        },
        body: JSON.stringify(dentistData),
      });

      throw redirect(
        303,
        locals.user.role === "DENTIST"
          ? `/dentists/edit/${dentistId}?saved=true`
          : "/dentists",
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
                  "No pudimos confirmar si los cambios del odontólogo se guardaron. Revisá la lista de odontólogos antes de volver a intentarlo.",
                fallbackMessage: "Error al actualizar el odontólogo.",
              }),
            }),
        oldData: {
          firstName,
          lastName,
          email,
          registrationNumber,
        },
      };
    }
  },

  assignSpecialty: async ({ params, request, locals }) => {
    if (!locals.user || !locals.authToken) {
      throw redirect(303, "/login");
    }
    requireClinicRole(locals.user);

    const dentistId = parseNumericId(params.id);
    if (!dentistId) {
      return { specialtyError: "Identificador de odontólogo inválido." };
    }

    const data = await request.formData();
    const rawSpecialtyId = String(data.get("specialtyId") || "").trim();
    if (!rawSpecialtyId) {
      return { specialtyError: "Seleccioná una especialidad para asignar." };
    }
    const specialtyId = parseNumericId(rawSpecialtyId);
    if (!specialtyId) {
      return { specialtyError: "Especialidad inválida." };
    }

    try {
      await apiFetch(
        `/api/specialties/dentists/${dentistId}/specialties/${specialtyId}`,
        {
          method: "POST",
          headers: getAuthHeaders(locals.authToken),
        },
      );
      return { specialtySuccess: "Especialidad asignada" };
    } catch (error) {
      return {
        specialtyError: specialtyErrorFrom(
          error,
          "No pudimos confirmar si la especialidad quedó asignada. Recargá la página para comprobarlo.",
          "No se pudo asignar la especialidad.",
        ),
      };
    }
  },

  removeSpecialty: async ({ params, request, locals }) => {
    if (!locals.user || !locals.authToken) {
      throw redirect(303, "/login");
    }
    requireClinicRole(locals.user);

    const dentistId = parseNumericId(params.id);
    if (!dentistId) {
      return { specialtyError: "Identificador de odontólogo inválido." };
    }

    const data = await request.formData();
    const specialtyId = parseNumericId(data.get("specialtyId"));
    if (!specialtyId) {
      return { specialtyError: "Especialidad inválida." };
    }

    try {
      await apiFetch(
        `/api/specialties/dentists/${dentistId}/specialties/${specialtyId}`,
        {
          method: "DELETE",
          headers: getAuthHeaders(locals.authToken),
        },
      );
      return { specialtySuccess: "Especialidad quitada" };
    } catch (error) {
      return {
        specialtyError: specialtyErrorFrom(
          error,
          "No pudimos confirmar si la especialidad se quitó. Recargá la página para comprobarlo.",
          "No se pudo quitar la especialidad.",
        ),
      };
    }
  },

  createSpecialty: async ({ params, request, locals }) => {
    if (!locals.user || !locals.authToken) {
      throw redirect(303, "/login");
    }
    requireClinicRole(locals.user);

    const dentistId = parseNumericId(params.id);
    if (!dentistId) {
      return { specialtyError: "Identificador de odontólogo inválido." };
    }

    const data = await request.formData();
    const name = String(data.get("name") || "").trim();
    const description = String(data.get("description") || "").trim();
    if (!name) {
      return { specialtyError: "El nombre de la especialidad es obligatorio." };
    }

    const headers = getAuthHeaders(locals.authToken);
    let created;
    try {
      created = await apiFetch("/api/specialties", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ name, description }),
      });
    } catch (error) {
      return {
        specialtyError: specialtyErrorFrom(
          error,
          "No pudimos confirmar si la especialidad se creó. Recargá la página para comprobarlo antes de volver a intentarlo.",
          "No se pudo crear la especialidad.",
        ),
      };
    }

    const createdId = parseNumericId(created?.id);
    if (createdId) {
      try {
        await apiFetch(
          `/api/specialties/dentists/${dentistId}/specialties/${createdId}`,
          {
            method: "POST",
            headers,
          },
        );
      } catch (assignError) {
        return {
          specialtyError: isUncertainBackendError(assignError)
            ? "La especialidad se creó, pero no pudimos confirmar si quedó asignada al odontólogo. Recargá la página para comprobarlo."
            : "La especialidad se creó, pero no se pudo asignar al odontólogo. Podés seleccionarla de la lista.",
        };
      }
    }
    return { specialtySuccess: "Especialidad creada y asignada" };
  },
};
