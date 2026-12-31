import { redirect } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders } from "#lib/api.js";
import { handleLoaderError, resolveMutationError } from "#lib/serverErrors.js";
import {
  readTreatmentFields,
  requireCatalogueAccess,
  requireCatalogueWriter,
} from "#lib/server/treatments.js";
import { parseNumericId } from "#lib/validation/routeId.js";

const UNCONFIRMED_MESSAGE =
  "No pudimos confirmar si la prestación se creó. Revisá la lista de prestaciones antes de volver a intentarlo.";

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
  const token = requireCatalogueAccess(locals, url);
  let specialties;
  try {
    specialties = await apiFetch("/api/specialties", {
      headers: getAuthHeaders(token),
    });
  } catch (err) {
    handleLoaderError(err);
  }
  if (!Array.isArray(specialties)) handleLoaderError(null);
  return { specialties };
}

/** @type {import('./$types').Actions} */
export const actions = {
  default: async ({ request, locals }) => {
    const token = requireCatalogueWriter(locals);
    const data = await request.formData();
    const specialtyId = String(data.get("specialtyId") || "");
    const { name, durations, directBooking } = readTreatmentFields(data);
    const oldData = { name, specialtyId, durations, directBooking };

    let created;
    try {
      created = await apiFetch("/api/treatments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(token),
        },
        body: JSON.stringify({
          name,
          specialtyId: Number(parseNumericId(specialtyId)) || null,
          durations,
          directBooking,
        }),
      });
    } catch (failure) {
      const err = /** @type {any} */ (failure);
      return {
        success: false,
        // The joined message of a validation 400 would repeat the field list.
        ...(err.fieldErrors && typeof err.fieldErrors === "object"
          ? { fieldErrors: err.fieldErrors }
          : {
              error: resolveMutationError(err, {
                uncertainMessage: UNCONFIRMED_MESSAGE,
                fallbackMessage: "No pudimos crear la prestación.",
              }),
            }),
        oldData,
      };
    }

    const id = parseNumericId(created?.id);
    if (!id) {
      return { success: false, error: UNCONFIRMED_MESSAGE, oldData };
    }
    throw redirect(303, `/treatments/edit/${id}?created=true`);
  },
};
