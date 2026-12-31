const FAILED = "No pudimos consultar los horarios libres en este momento.";

/**
 * @typedef {Object} SlotState
 * @property {string[]} slots
 * @property {boolean} loading
 * @property {string} error
 * @property {boolean} ready Whether `slots` answer the current choice.
 */

/** @returns {SlotState} */
export const noSlots = () => ({
  slots: [],
  loading: false,
  error: "",
  ready: false,
});

/**
 * Free start times of the current choice. A new choice aborts the previous
 * request, so a slow answer never replaces the times of the current one.
 *
 * @param {(state: SlotState) => void} apply
 */
export function createSlotLoader(apply) {
  let current = "";
  /** @type {AbortController | null} */
  let controller = null;

  async function load() {
    controller?.abort();
    const own = new AbortController();
    controller = own;
    apply({ ...noSlots(), loading: true });

    /** @type {SlotState} */
    let next = { ...noSlots(), error: FAILED };
    try {
      const response = await fetch(current, { signal: own.signal });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        next.error =
          (typeof payload?.message === "string" && payload.message.trim()) ||
          "No pudimos consultar los horarios libres.";
      } else if (
        Array.isArray(payload) &&
        payload.every((slot) => typeof slot === "string")
      ) {
        next = { slots: payload, loading: false, error: "", ready: true };
      }
    } catch {
      // A network failure keeps the default message.
    }
    if (controller === own) apply(next);
  }

  function stop() {
    controller?.abort();
    controller = null;
  }

  return {
    /** @param {string} url Empty while the choice is incomplete. */
    sync(url) {
      if (url === current) return undefined;
      current = url;
      if (url) return load();
      stop();
      apply(noSlots());
      return undefined;
    },
    reload: () => (current ? load() : undefined),
    stop,
  };
}
