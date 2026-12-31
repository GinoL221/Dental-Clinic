/**
 * `use:enhance` handler for forms that carry personal data. One request at a
 * time per visit, typed data is kept, a lost response never replaces the page
 * with an error screen, and an answer from an earlier visit is dropped.
 *
 * @param {Object} options
 * @param {() => number} options.visit Changes every time the screen is left.
 * @param {() => void} options.onStart
 * @param {(lost: boolean) => void | Promise<void>} options.onDone
 * @returns {import('$app/forms').SubmitFunction}
 */
export function createFrontDeskEnhance({ visit, onStart, onDone }) {
  /** @type {number | null} */
  let waitingVisit = null;
  return ({ cancel }) => {
    const sentIn = visit();
    if (waitingVisit === sentIn) {
      cancel();
      return;
    }
    waitingVisit = sentIn;
    onStart();
    return async ({ result, update }) => {
      // Applying it now would show one person's data over another screen.
      if (visit() !== sentIn) return;
      try {
        if (result.type !== "error") {
          await update({ reset: false, invalidateAll: false });
        }
      } finally {
        waitingVisit = null;
        await onDone(result.type === "error");
      }
    };
  };
}
