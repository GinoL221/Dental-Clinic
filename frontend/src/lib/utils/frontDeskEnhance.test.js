import { describe, it, expect, vi } from "vitest";
import { createFrontDeskEnhance } from "./frontDeskEnhance.js";

/** A screen that can be left while a request is still in flight. */
function screen() {
  let visit = 0;
  const onStart = vi.fn();
  const onDone = vi.fn();
  const submit = /** @type {any} */ (
    createFrontDeskEnhance({ visit: () => visit, onStart, onDone })
  );
  return {
    onStart,
    onDone,
    leave: () => (visit += 1),
    /** @returns {{ cancel: import('vitest').Mock, answer?: Function }} */
    send() {
      const cancel = vi.fn();
      return { cancel, answer: submit({ cancel }) };
    },
  };
}

const success = { type: "success", data: {} };

describe("createFrontDeskEnhance", () => {
  it("sends one request at a time and accepts another after the answer", async () => {
    const page = screen();
    const first = page.send();
    expect(page.send().cancel).toHaveBeenCalledOnce();

    const update = vi.fn();
    await first.answer?.({ result: success, update });
    expect(update).toHaveBeenCalledWith({ reset: false, invalidateAll: false });
    expect(page.onDone).toHaveBeenCalledWith(false);
    expect(page.send().cancel).not.toHaveBeenCalled();
  });

  it("can send again after leaving, before and after the late answer", async () => {
    const page = screen();
    const late = page.send();
    page.leave();

    const current = page.send();
    expect(current.cancel).not.toHaveBeenCalled();

    const staleUpdate = vi.fn();
    await late.answer?.({ result: success, update: staleUpdate });
    expect(staleUpdate).not.toHaveBeenCalled();
    expect(page.onDone).not.toHaveBeenCalled();
    // The late answer does not release the request that is still in flight.
    expect(page.send().cancel).toHaveBeenCalledOnce();

    const update = vi.fn();
    await current.answer?.({ result: success, update });
    expect(update).toHaveBeenCalledOnce();
    expect(page.send().cancel).not.toHaveBeenCalled();
  });

  it("reports a lost response without replacing the page", async () => {
    const page = screen();
    const update = vi.fn();
    await page.send().answer?.({ result: { type: "error" }, update });
    expect(update).not.toHaveBeenCalled();
    expect(page.onDone).toHaveBeenCalledWith(true);
    expect(page.send().cancel).not.toHaveBeenCalled();
  });
});
