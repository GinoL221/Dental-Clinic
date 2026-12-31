/**
 * `use:enhance` handler for forms that carry personal data. One request at a
 * time, typed data is kept, a lost response never replaces the page with an
 * error screen, and an answer arriving after leaving is dropped.
 *
 * @param {Object} options
 * @param {() => boolean} options.isGone
 * @param {() => void} options.onStart
 * @param {(lost: boolean) => void | Promise<void>} options.onDone
 * @returns {import('$app/forms').SubmitFunction}
 */
export function createFrontDeskEnhance({ isGone, onStart, onDone }) {
  let busy = false;
  return ({ cancel }) => {
    if (busy) {
      cancel();
      return;
    }
    busy = true;
    onStart();
    return async ({ result, update }) => {
      // Applying it now would show one person's data over another screen.
      if (isGone()) return;
      try {
        if (result.type !== "error") {
          await update({ reset: false, invalidateAll: false });
        }
      } finally {
        busy = false;
        await onDone(result.type === "error");
      }
    };
  };
}
