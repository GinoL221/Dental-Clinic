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
        refreshAll: reload,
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

  it("drops the sent values of a rejection so newer edits survive", async () => {
    const { handler } = setup();
    const result = {
      type: "success",
      data: { success: false, error: "No", oldData: { name: "sent" } },
    };
    const after = handler({ cancel: vi.fn(), submitter: null });
    await after({ result, update: vi.fn() });
    expect(result.data).toEqual({ success: false, error: "No" });
  });

  it("ignores an answer for a page left and opened again", async () => {
    const { handler, onDone } = setup();
    const update = vi.fn();
    const formElement = document.createElement("form");
    document.body.append(formElement);
    const after = handler({ cancel: vi.fn(), submitter: null, formElement });
    // Leaving destroys the form; returning to the same path builds another one.
    formElement.remove();
    await after({ result: { type: "redirect" }, update });
    expect(update).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith(false);
  });

  it("ignores an answer after the page says it was left", async () => {
    const { handler } = setup();
    const update = vi.fn();
    const after = handler({ cancel: vi.fn(), submitter: null });
    handler.leave();
    await after({ result: { type: "redirect" }, update });
    expect(update).not.toHaveBeenCalled();
  });

  it("follows up only on an answer it applied", async () => {
    const onAnswer = vi.fn();
    const handler = /** @type {any} */ (
      createKeepingEnhance({ onStart: vi.fn(), onDone: vi.fn(), onAnswer })
    );
    const result = { type: "success", data: { success: false } };
    await handler({ cancel: vi.fn() })({ result, update: vi.fn() });
    expect(onAnswer).toHaveBeenCalledWith(result);
    const after = handler({ cancel: vi.fn() });
    handler.leave();
    await after({ result, update: vi.fn() });
    expect(onAnswer).toHaveBeenCalledTimes(1);
  });

  it("hands over an ignored answer so that its outcome is not forgotten", async () => {
    const onIgnored = vi.fn();
    const handler = /** @type {any} */ (
      createKeepingEnhance({ onStart: vi.fn(), onDone: vi.fn(), onIgnored })
    );
    const result = { type: "success", data: { success: true } };
    const update = vi.fn();
    const after = handler({ cancel: vi.fn(), submitter: null });
    handler.leave();
    await after({ result, update });
    expect(update).not.toHaveBeenCalled();
    expect(onIgnored).toHaveBeenCalledWith(result);
  });
});
