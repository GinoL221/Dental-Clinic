import { error } from "@sveltejs/kit";
import { requireSession } from "#lib/sessionGuard.js";

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
  const { user } = requireSession(locals, url);
  if (user.role !== "RECEPTIONIST") {
    throw error(403, "Esta pantalla es solo para el personal de recepción.");
  }
  return { user };
}
