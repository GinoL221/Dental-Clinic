import { apiFetch, getAuthHeaders } from "#lib/api.js";
import { handleLoaderError } from "#lib/serverErrors.js";
import { requireCatalogueAccess } from "#lib/server/treatments.js";

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
  const token = requireCatalogueAccess(locals, url);
  let treatments;
  try {
    treatments = await apiFetch("/api/treatments", {
      headers: getAuthHeaders(token),
    });
  } catch (err) {
    handleLoaderError(err);
  }
  // A failed or unreadable load is never shown as an empty catalogue.
  if (!Array.isArray(treatments)) handleLoaderError(null);
  return { treatments };
}
