import { getDemoConfig } from "../lib/server/demoConfig.js";

/** @type {import('./$types').LayoutServerLoad} */
export async function load({ locals }) {
  return {
    demo: await getDemoConfig(locals),
    user: locals.user,
    ...(locals.backendUnavailable ? { backendUnavailable: true } : {}),
  };
}
