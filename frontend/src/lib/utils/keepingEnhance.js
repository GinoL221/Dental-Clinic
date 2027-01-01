/**
 * `use:enhance` handler that keeps what was typed. A lost response never
 * replaces the page with an error screen, and page data is reloaded only after
 * a confirmed change: reloading during an outage would drop the form. A
 * rejection does not restore the values that were sent, so edits made while
 * waiting survive. An answer that arrives after leaving the page is ignored,
 * redirects included, even when the same path is open again.
 *
 * @param {Object} options
 * @param {(submitter: HTMLElement | null) => void} options.onStart Receives the
 *   button that sent the form.
 * @param {(lost: boolean) => void | Promise<void>} options.onDone
 * @param {(result: any) => void | Promise<void>} [options.onAnswer] Follows an
 *   answer that was applied to the page.
 * @param {() => Promise<void>} [options.refreshBeforeReceipt] Refresh a saved
 *   result separately so navigation can be checked again before applying it.
 * @param {(result: any) => void} [options.onIgnored] Receives an answer that
 *   arrived after leaving, which the page does not apply.
 * @returns {import('$app/forms').SubmitFunction & { leave: () => void }}
 *   `leave` drops the pending answer of a page that is reused in place.
 */
export function createKeepingEnhance({
  onStart,
  onDone,
  onAnswer,
  onIgnored,
  refreshBeforeReceipt,
}) {
  let waiting = false;
  let visit = 0;

  /** @type {import('$app/forms').SubmitFunction} */
  const handler = ({ cancel, submitter, formElement }) => {
    if (waiting) {
      cancel();
      return;
    }
    waiting = true;
    const sentFrom = location.pathname;
    const sentIn = visit;
    onStart(submitter);
    return async ({ result, update }) => {
      // Leaving destroys the form; coming back builds another one.
      const left = () =>
        location.pathname !== sentFrom ||
        visit !== sentIn ||
        formElement?.isConnected === false;
      let lost = result.type === "error";
      try {
        if (left()) {
          onIgnored?.(result);
        } else if (result.type !== "error") {
          const data = /** @type {any} */ (
            "data" in result ? result.data : undefined
          );
          const rejected = data?.success === false;
          // The fields already hold what was sent, plus any later edit.
          if (rejected) delete data.oldData;
          const refresh =
            result.type === "success" && !rejected && refreshBeforeReceipt;
          if (refresh) {
            try {
              await refresh();
            } catch {
              if (left()) onIgnored?.(result);
              else lost = true;
              return;
            }
            if (left()) {
              onIgnored?.(result);
              return;
            }
          }
          await update({ reset: false, refreshAll: !rejected && !refresh });
          await onAnswer?.(result);
        }
      } finally {
        waiting = false;
        await onDone(lost && !left());
      }
    };
  };

  return Object.assign(handler, {
    leave() {
      visit += 1;
    },
  });
}
