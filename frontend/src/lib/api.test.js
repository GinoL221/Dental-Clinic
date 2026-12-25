import { describe, it, expect, vi } from "vitest";
import {
  getAuthHeaders,
  apiFetch,
  DEFAULT_TIMEOUT_MS,
  isAuthInvalidError,
  isUncertainBackendError,
} from "./api.js";

describe("API Client Wrapper", () => {
  it("generates Authorization headers", () => {
    expect(getAuthHeaders("test-token")).toEqual({
      Authorization: "Bearer test-token",
    });
  });

  it("fetches JSON data from the backend URL", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response('{"success":true}', {
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(apiFetch("/api/test")).resolves.toEqual({ success: true });
    expect(global.fetch).toHaveBeenCalledWith(
      "http://localhost:8080/api/test",
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    );
    expect(DEFAULT_TIMEOUT_MS).toBeGreaterThan(0);
  });

  it("parses mixed-case JSON media types as JSON", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response('{"ok":true}', {
        headers: { "Content-Type": "Application/JSON" },
      }),
    );

    await expect(apiFetch("/api/test")).resolves.toEqual({ ok: true });
  });

  it("parses application/problem+json success responses as JSON", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response('{"ok":true}', {
        headers: { "Content-Type": "application/problem+json" },
      }),
    );

    await expect(apiFetch("/api/test")).resolves.toEqual({ ok: true });
  });

  it.each([200, 204])(
    "returns null for an empty %i response",
    async (status) => {
      global.fetch = vi.fn().mockResolvedValue(new Response(null, { status }));

      await expect(apiFetch("/api/test")).resolves.toBeNull();
    },
  );

  it("returns successful plain-text responses unchanged", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response("Updated", {
        headers: { "Content-Type": "text/plain" },
      }),
    );

    await expect(apiFetch("/api/test")).resolves.toBe("Updated");
  });

  it("uses the plain-text error body as the error message and preserves response metadata", async () => {
    const response = new Response("Invalid input", {
      status: 422,
      headers: { "Content-Type": "text/plain" },
    });
    global.fetch = vi.fn().mockResolvedValue(response);

    await expect(apiFetch("/api/test")).rejects.toMatchObject({
      message: "Invalid input",
      status: 422,
      response,
    });
  });

  it("uses JSON error messages and preserves response metadata", async () => {
    const response = new Response('{"message":"Not allowed"}', {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
    global.fetch = vi.fn().mockResolvedValue(response);

    await expect(apiFetch("/api/test")).rejects.toMatchObject({
      message: "Not allowed",
      status: 403,
      response,
    });
  });

  it("preserves metadata for null JSON HTTP error bodies", async () => {
    const response = new Response("null", {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
    global.fetch = vi.fn().mockResolvedValue(response);

    await expect(apiFetch("/api/test")).rejects.toMatchObject({
      message: "HTTP error! status: 400",
      status: 400,
      response,
    });
  });

  it("preserves metadata for malformed JSON HTTP error bodies", async () => {
    const response = new Response("{invalid", {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
    global.fetch = vi.fn().mockResolvedValue(response);

    await expect(apiFetch("/api/test")).rejects.toMatchObject({
      message: "HTTP error! status: 500",
      status: 500,
      response,
    });
  });

  it("uses the status fallback when a JSON error message is not a string", async () => {
    const response = new Response('{"message":{"detail":"invalid"}}', {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
    global.fetch = vi.fn().mockResolvedValue(response);

    await expect(apiFetch("/api/test")).rejects.toMatchObject({
      message: "HTTP error! status: 400",
      status: 400,
      response,
    });
  });

  it("rejects malformed bodies declared as JSON", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response("{invalid", {
        headers: { "Content-Type": "application/json" },
      }),
    );

    const error = await apiFetch("/api/test").catch((e) => e);
    expect(error).toBeInstanceOf(SyntaxError);
    expect(error.kind).toBe("parse");
    expect(error.message).toMatch(/^Invalid JSON response from \/api\/test:/);
    expect(error.cause).toBeInstanceOf(SyntaxError);
  });

  it("attaches fieldErrors from JSON validation error bodies", async () => {
    const response = new Response(
      JSON.stringify({
        error: "Datos inválidos",
        message: "email: El email es requerido",
        path: "/api/patients",
        status: 400,
        fieldErrors: { email: "El email es requerido" },
      }),
      {
        status: 400,
        headers: { "Content-Type": "application/json" },
      },
    );
    global.fetch = vi.fn().mockResolvedValue(response);

    await expect(apiFetch("/api/test")).rejects.toMatchObject({
      message: "email: El email es requerido",
      fieldErrors: { email: "El email es requerido" },
    });
  });

  it("does not attach fieldErrors when the JSON error body has none", async () => {
    const response = new Response('{"message":"El email ya está registrado"}', {
      status: 409,
      headers: { "Content-Type": "application/json" },
    });
    global.fetch = vi.fn().mockResolvedValue(response);

    const error = await apiFetch("/api/test").catch((e) => e);
    expect(error.fieldErrors).toBeUndefined();
  });

  it("rejects network failures tagged with kind=network", async () => {
    const failure = new TypeError("Network unavailable");
    global.fetch = vi.fn().mockRejectedValue(failure);

    const err = await apiFetch("/api/test").catch((e) => e);
    expect(err).toBe(failure);
    expect(err.kind).toBe("network");
    expect(isUncertainBackendError(err)).toBe(true);
    expect(isAuthInvalidError(err)).toBe(false);
  });

  it("aborts hanging requests when timeoutMs expires and tags kind=timeout", async () => {
    global.fetch = vi.fn(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(
              init.signal.reason ||
                new DOMException("Timed out", "TimeoutError"),
            );
          });
        }),
    );

    const err = await apiFetch("/api/slow", { timeoutMs: 25 }).catch((e) => e);
    expect(err.kind).toBe("timeout");
    expect(isUncertainBackendError(err)).toBe(true);
    expect(isAuthInvalidError(err)).toBe(false);
  });

  it("classifies auth-invalid vs uncertain backend errors accurately", () => {
    expect(isAuthInvalidError({ status: 401, kind: "http" })).toBe(true);
    expect(isAuthInvalidError({ status: 403, kind: "http" })).toBe(true);
    expect(isAuthInvalidError({ status: 503, kind: "http" })).toBe(false);
    expect(isAuthInvalidError({ kind: "network" })).toBe(false);

    expect(isUncertainBackendError({ status: 503, kind: "http" })).toBe(true);
    expect(isUncertainBackendError({ status: 500, kind: "http" })).toBe(true);
    expect(isUncertainBackendError({ kind: "timeout" })).toBe(true);
    expect(isUncertainBackendError({ kind: "network" })).toBe(true);
    expect(isUncertainBackendError({ kind: "parse" })).toBe(true);
    expect(isUncertainBackendError({ status: 409, kind: "http" })).toBe(false);
    expect(isUncertainBackendError({ status: 400, kind: "http" })).toBe(false);
    expect(isUncertainBackendError({ status: 401, kind: "http" })).toBe(false);
  });

  it("does not copy raw HTML proxy error bodies into error.message", async () => {
    const response = new Response(
      "<!DOCTYPE html><html><body>502</body></html>",
      {
        status: 502,
        headers: { "Content-Type": "text/html" },
      },
    );
    global.fetch = vi.fn().mockResolvedValue(response);

    await expect(apiFetch("/api/test")).rejects.toMatchObject({
      message: "HTTP error! status: 502",
      status: 502,
      kind: "http",
    });
  });

  it("propagates network/timeout failures while reading a non-OK error body", async () => {
    const fakeResponse = {
      ok: false,
      status: 400,
      headers: new Headers({ "Content-Type": "application/json" }),
      text: vi.fn().mockRejectedValue(new TypeError("stream dropped")),
    };
    global.fetch = vi.fn().mockResolvedValue(fakeResponse);

    const err = await apiFetch("/api/test").catch((e) => e);
    expect(err.kind).toBe("network");
    expect(isUncertainBackendError(err)).toBe(true);
  });

  it("preserves caller-initiated AbortSignal errors without reclassifying as timeout", async () => {
    const controller = new AbortController();
    const abortReason = new DOMException("Caller cancelled", "AbortError");
    global.fetch = vi.fn((_url, init) => {
      controller.abort(abortReason);
      return Promise.reject(init?.signal?.reason || abortReason);
    });

    const err = await apiFetch("/api/test", {
      signal: controller.signal,
      timeoutMs: 5000,
    }).catch((e) => e);
    expect(err).toBe(abortReason);
    expect(err.kind).toBeUndefined();
  });
});
