import { writable } from "svelte/store";

/**
 * The patient's last booking request while nobody has seen its answer. It
 * outlives the form that sent it. Written only in the browser: on the server it
 * stays empty.
 *
 * @type {import('svelte/store').Writable<{ userId: unknown, waiting: boolean } | null>}
 */
export const unseenBooking = writable(null);
