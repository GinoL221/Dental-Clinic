import { describe, it, expect, vi, beforeEach } from "vitest";
import { actions } from "./+page.server.js";
import * as api from "../../../../lib/api.js";
import { createMockEvent } from "../../../../test/mockFactory.js";

vi.mock("../../../../lib/api.js", async (importOriginal) => {
  const actual = /** @type {typeof import('../../../../lib/api.js')} */ (
    await importOriginal()
  );
  return { ...actual, apiFetch: vi.fn() };
});

/** @param {boolean} demoMode @param {string} stored @param {string} sent */
async function submittedDescription(demoMode, stored, sent) {
  vi.mocked(api.apiFetch).mockImplementation((endpoint) =>
    Promise.resolve(
      endpoint === "/api/auth/demo-config"
        ? { demoMode, demoResetEnabled: false, appointmentReasons: [] }
        : { id: 1, description: stored, status: "SCHEDULED" },
    ),
  );
  const event = createMockEvent({
    params: { id: "1" },
    locals: { user: { role: "ADMIN" }, authToken: "t" },
    request: {
      formData: vi
        .fn()
        .mockResolvedValue(new URLSearchParams({ description: sent })),
    },
  });
  await expect(actions.default(event)).rejects.toMatchObject({ status: 303 });
  const put = vi
    .mocked(api.apiFetch)
    .mock.calls.find(([, options]) => options?.method === "PUT");
  return JSON.parse(String(put?.[1]?.body)).description;
}

describe("Edit action with a multi-line legacy reason", () => {
  beforeEach(() => vi.resetAllMocks());

  it("sends the stored value back when only form line endings differ", async () => {
    expect(await submittedDescription(true, "uno\ndos", "uno\r\ndos")).toBe(
      "uno\ndos",
    );
  });

  it("leaves normal mode submissions untouched", async () => {
    expect(await submittedDescription(false, "uno\ndos", "uno\r\ndos")).toBe(
      "uno\r\ndos",
    );
  });
});
