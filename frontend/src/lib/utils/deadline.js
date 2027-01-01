/** Longest delay setTimeout accepts; a longer one would fire at once. */
const MAX_DELAY_MS = 2 ** 31 - 1;

/**
 * Calls `onExpire` once more than `msLeft` milliseconds have passed. It measures
 * elapsed time, so a wrong device clock does not matter.
 *
 * @param {number} msLeft NaN or a negative number expires at once
 * @param {() => void} onExpire
 * @returns {() => void} stops watching
 */
export function watchDeadline(msLeft, onExpire) {
  const startedAt = Date.now();
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;

  function stop() {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", check);
  }

  function check() {
    clearTimeout(timer);
    const remaining = msLeft - (Date.now() - startedAt);
    if (!(remaining >= 0)) {
      stop();
      onExpire();
      return;
    }
    timer = setTimeout(check, Math.min(remaining + 1, MAX_DELAY_MS));
  }

  // Timers stop while a phone is locked, so check again when the page returns.
  document.addEventListener("visibilitychange", check);
  check();
  return stop;
}
