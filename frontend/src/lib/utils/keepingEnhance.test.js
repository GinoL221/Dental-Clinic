import { describe, it, expect, vi } from "vitest";
import { createKeepingEnhance } from "./keepingEnhance.js";

function setup() {
  const onStart = vi.fn();
  const onDone = vi.fn();
  const handler = /** @type {any} */ (
    createKeepingEnhance({ onStart, onDone })
  );
  return { onStart, onDone, handler };
}

describe("createKeepingEnhance", () => {
  it.each([
    ["a confirmed change", { success: true }, true],
    ["a rejected one", { success: false }, false],
  ])(
    "keeps the fields and reloads only after %s",
    async (_name, data, reload) => {
      const { handler, onDone } = setup();
      const update = vi.fn();
      const after = handler({ cancel: vi.fn(), submitter: null });
      await after({ result: { type: "success", data }, update });
      expect(update).toHaveBeenCalledWith({
        reset: false,
        invalidateAll: reload,
      });
      expect(onDone).toHaveBeenCalledWith(false);
    },
  );

  it("reports a lost response without applying it", async () => {
    const { handler, onDone } = setup();
    const update = vi.fn();
    const after = handler({ cancel: vi.fn(), submitter: null });
    await after({ result: { type: "error" }, update });
    expect(update).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith(true);
  });

  it("cancels a second submit until the first one ends", async () => {
    const { handler, onStart } = setup();
    const after = handler({ cancel: vi.fn(), submitter: null });
    const cancel = vi.fn();
    expect(handler({ cancel, submitter: null })).toBeUndefined();
    expect(cancel).toHaveBeenCalled();
    await after({ result: { type: "error" }, update: vi.fn() });
    handler({ cancel: vi.fn(), submitter: null });
    expect(onStart).toHaveBeenCalledTimes(2);
  });

  it("ignores an answer that arrives after leaving the page", async () => {
    const { handler, onDone } = setup();
    const update = vi.fn();
    const after = handler({ cancel: vi.fn(), submitter: null });
    const start = location.pathname;
    history.pushState({}, "", "/elsewhere");
    try {
      await after({ result: { type: "redirect" }, update });
    } finally {
      history.pushState({}, "", start);
    }
    expect(update).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith(false);
  });
});
