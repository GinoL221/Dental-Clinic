/**
 * `use:enhance` handler that keeps what was typed. A lost response never
 * replaces the page with an error screen, and page data is reloaded only after
 * a confirmed change: reloading during an outage would drop the form. An answer
 * that arrives after leaving the page is ignored, redirects included.
 *
 * @param {Object} options
 * @param {(submitter: HTMLElement | null) => void} options.onStart Receives the
 *   button that sent the form.
 * @param {(lost: boolean) => void | Promise<void>} options.onDone
 * @returns {import('$app/forms').SubmitFunction}
 */
export function createKeepingEnhance({ onStart, onDone }) {
  let waiting = false;
  return ({ cancel, submitter }) => {
    if (waiting) {
      cancel();
      return;
    }
    waiting = true;
    const sentFrom = location.pathname;
    onStart(submitter);
    return async ({ result, update }) => {
      const left = location.pathname !== sentFrom;
      try {
        if (!left && result.type !== "error") {
          const rejected =
            "data" in result &&
            /** @type {any} */ (result.data)?.success === false;
          await update({ reset: false, invalidateAll: !rejected });
        }
      } finally {
        waiting = false;
        await onDone(!left && result.type === "error");
      }
    };
  };
}
