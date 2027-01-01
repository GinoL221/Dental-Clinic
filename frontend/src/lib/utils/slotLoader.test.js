import { describe, it, expect, vi, afterEach } from "vitest";
import { createSlotLoader } from "./slotLoader.js";

/** @param {unknown} body @param {number} [status] */
const answer = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

function setup() {
  /** @type {any} */
  let state;
  const loader = createSlotLoader((next) => (state = next));
  return { loader, state: () => state };
}

describe("createSlotLoader", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("never lets a slow earlier answer replace the current times", async () => {
    /** @type {Array<(r: Response) => void>} */
    const pending = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise((resolve) => pending.push(resolve))),
    );
    const { loader, state } = setup();
    const first = loader.sync("/a");
    const second = loader.sync("/b");
    pending[1](answer(["10:00"]));
    await second;
    pending[0](answer(["08:00"]));
    await first;
    expect(state()).toEqual({
      slots: ["10:00"],
      loading: false,
      error: "",
      ready: true,
    });
  });

  it("asks once per choice and again on reload", async () => {
    const fetch = vi.fn(async () => answer(["10:00"]));
    vi.stubGlobal("fetch", fetch);
    const { loader } = setup();
    await loader.sync("/a");
    await loader.sync("/a");
    expect(fetch).toHaveBeenCalledTimes(1);
    await loader.reload();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("forgets the times when the choice is incomplete", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => answer(["10:00"])),
    );
    const { loader, state } = setup();
    await loader.sync("/a");
    loader.sync("");
    expect(state()).toEqual({
      slots: [],
      loading: false,
      error: "",
      ready: false,
    });
  });

  it.each([
    [
      "the message of a rejection",
      async () => answer({ message: "Prestación desactivada" }, 409),
      "Prestación desactivada",
    ],
    [
      "an unexpected body",
      async () => answer({ slots: [] }),
      "No pudimos consultar los horarios libres en este momento.",
    ],
    [
      "a network failure",
      async () => Promise.reject(new TypeError("Failed to fetch")),
      "No pudimos consultar los horarios libres en este momento.",
    ],
  ])("tells %s apart from having no times", async (_name, fetch, error) => {
    vi.stubGlobal("fetch", vi.fn(fetch));
    const { loader, state } = setup();
    await loader.sync("/a");
    expect(state()).toEqual({
      slots: [],
      loading: false,
      error,
      ready: false,
    });
  });
});
