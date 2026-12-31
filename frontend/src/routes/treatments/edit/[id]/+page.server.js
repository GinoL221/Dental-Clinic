import { error } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders } from "#lib/api.js";
import { handleLoaderError, resolveMutationError } from "#lib/serverErrors.js";
import {
  readTreatmentFields,
  requireCatalogueAccess,
  requireCatalogueWriter,
} from "#lib/server/treatments.js";
import { parseNumericId } from "#lib/validation/routeId.js";

const INVALID_ID = "Identificador de prestación inválido.";
const UNCONFIRMED_SAVE =
  "No pudimos confirmar si los cambios de la prestación se guardaron. Revisá la lista de prestaciones antes de volver a intentarlo.";

/**
 * The holders of the specialty, each marked as enabled or not. Without the
 * dentists list only the enabled ones are known.
 *
 * @param {any} treatment
 * @param {any[] | null} all
 */
function eligibleDentists(treatment, all) {
  const enabled = new Set(
    treatment.dentists.map((/** @type {any} */ d) => d.id),
  );
  const holders = (all ?? []).filter((dentist) =>
    dentist.specialties?.some(
      (/** @type {any} */ s) => s.id === treatment.specialty.id,
    ),
  );
  const listed = new Set(holders.map((dentist) => dentist.id));
  return [
    ...holders,
    ...treatment.dentists.filter((/** @type {any} */ d) => !listed.has(d.id)),
  ]
    .map(({ id, firstName, lastName }) => ({
      id,
      firstName,
      lastName,
      enabled: enabled.has(id),
    }))
    .sort((a, b) =>
      `${a.lastName} ${a.firstName}`.localeCompare(
        `${b.lastName} ${b.firstName}`,
        "es",
      ),
    );
}

/** @type {import('./$types').PageServerLoad} */
export async function load({ params, locals, url }) {
  const token = requireCatalogueAccess(locals, url);
  const id = parseNumericId(params.id);
  if (!id) throw error(400, INVALID_ID);

  const headers = getAuthHeaders(token);
  let treatments;
  let dentists;
  try {
    // There is no read by id: the treatment comes from the list.
    [treatments, dentists] = await Promise.all([
      apiFetch("/api/treatments", { headers }),
      apiFetch("/api/dentists", { headers }).catch(() => null),
    ]);
  } catch (err) {
    handleLoaderError(err);
  }
  if (!Array.isArray(treatments)) handleLoaderError(null);

  const treatment = treatments.find((t) => String(t.id) === id);
  if (!treatment) throw error(404, "Prestación no encontrada.");

  const all = Array.isArray(dentists) ? dentists : null;
  return {
    treatment,
    dentists: eligibleDentists(treatment, all),
    dentistsUnavailable: all === null,
  };
}

/**
 * @param {string} method
 * @param {string} done
 * @param {{ uncertainMessage: string, fallbackMessage: string }} messages
 * @returns {import('./$types').Action}
 */
function dentistLink(method, done, messages) {
  return async ({ params, request, locals }) => {
    const token = requireCatalogueWriter(locals);
    const id = parseNumericId(params.id);
    const dentistId = parseNumericId(
      (await request.formData()).get("dentistId"),
    );
    if (!id || !dentistId) {
      return { success: false, dentistError: "Identificador inválido." };
    }
    try {
      const answer = await apiFetch(
        `/api/treatments/${id}/dentists/${dentistId}`,
        { method, headers: getAuthHeaders(token) },
      );
      // The backend answers 204: any body came from somewhere else.
      if (answer !== null) {
        return { success: false, dentistError: messages.uncertainMessage };
      }
    } catch (failure) {
      return {
        success: false,
        dentistError: resolveMutationError(failure, messages),
      };
    }
    return { success: true, dentistMessage: done };
  };
}

/** @type {import('./$types').Actions} */
export const actions = {
  update: async ({ params, request, locals }) => {
    const token = requireCatalogueWriter(locals);
    const id = parseNumericId(params.id);
    if (!id) return { success: false, error: INVALID_ID };

    const data = await request.formData();
    const oldData = {
      ...readTreatmentFields(data),
      active: data.has("active"),
    };
    try {
      const saved = await apiFetch(`/api/treatments/${id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(token),
        },
        body: JSON.stringify(oldData),
      });
      if (parseNumericId(saved?.id) !== id) {
        return { success: false, error: UNCONFIRMED_SAVE, oldData };
      }
    } catch (failure) {
      const err = /** @type {any} */ (failure);
      return {
        success: false,
        ...(err.fieldErrors && typeof err.fieldErrors === "object"
          ? { fieldErrors: err.fieldErrors }
          : {
              error: resolveMutationError(err, {
                uncertainMessage: UNCONFIRMED_SAVE,
                fallbackMessage: "No pudimos guardar los cambios.",
              }),
            }),
        oldData,
      };
    }
    return { success: true, saved: true };
  },

  enable: dentistLink("PUT", "Odontólogo habilitado.", {
    uncertainMessage:
      "No pudimos confirmar si el odontólogo quedó habilitado. Actualizá la página para comprobarlo.",
    fallbackMessage: "No pudimos habilitar al odontólogo.",
  }),

  disable: dentistLink("DELETE", "Odontólogo deshabilitado.", {
    uncertainMessage:
      "No pudimos confirmar si el odontólogo quedó deshabilitado. Actualizá la página para comprobarlo.",
    fallbackMessage: "No pudimos deshabilitar al odontólogo.",
  }),
};
