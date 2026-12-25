import { describe, it, expect } from "vitest";
import { resolveMutationError, handleLoaderError } from "./serverErrors.js";
import { BACKEND_UNAVAILABLE_MESSAGE } from "./sessionGuard.js";

describe("serverErrors", () => {
  describe("resolveMutationError", () => {
    const msgs = {
      uncertainMessage: "No pudimos confirmar si se guardó.",
      fallbackMessage: "No se pudo guardar.",
    };

    it("returns uncertainMessage for 5xx, network, timeout, and parse errors", () => {
      expect(
        resolveMutationError(
          Object.assign(new Error("HTTP error! status: 503"), {
            status: 503,
            kind: "http",
          }),
          msgs,
        ),
      ).toBe(msgs.uncertainMessage);

      expect(
        resolveMutationError(
          Object.assign(new TypeError("fetch failed"), { kind: "network" }),
          msgs,
        ),
      ).toBe(msgs.uncertainMessage);

      expect(
        resolveMutationError(
          Object.assign(new Error("Timeout"), { kind: "timeout" }),
          msgs,
        ),
      ).toBe(msgs.uncertainMessage);

      expect(
        resolveMutationError(
          Object.assign(new SyntaxError("Invalid JSON response from /api/x"), {
            kind: "parse",
          }),
          msgs,
        ),
      ).toBe(msgs.uncertainMessage);
    });

    it("returns the backend Spanish message for safe 4xx errors", () => {
      expect(
        resolveMutationError(
          Object.assign(new Error("El email ya está registrado"), {
            status: 409,
            kind: "http",
          }),
          msgs,
        ),
      ).toBe("El email ya está registrado");
    });

    it("returns fallbackMessage for 4xx errors with generic/empty messages", () => {
      expect(
        resolveMutationError(
          Object.assign(new Error("HTTP error! status: 409"), {
            status: 409,
            kind: "http",
          }),
          msgs,
        ),
      ).toBe(msgs.fallbackMessage);
    });
  });

  describe("handleLoaderError", () => {
    const msgs = {
      notFoundMessage: "Registro no encontrado.",
      forbiddenMessage: "Sin permisos.",
      fallbackMessage: "Datos inválidos.",
    };

    it("throws SvelteKit 404 HttpError on backend 404", () => {
      expect(() =>
        handleLoaderError(
          Object.assign(new Error("HTTP error! status: 404"), {
            status: 404,
            kind: "http",
          }),
          msgs,
        ),
      ).toThrowError(
        expect.objectContaining({
          status: 404,
          body: expect.objectContaining({ message: "Registro no encontrado." }),
        }),
      );
    });

    it("throws SvelteKit 403 HttpError preserving safe backend message", () => {
      expect(() =>
        handleLoaderError(
          Object.assign(new Error("No podés editar otro perfil"), {
            status: 403,
            kind: "http",
          }),
          msgs,
        ),
      ).toThrowError(
        expect.objectContaining({
          status: 403,
          body: expect.objectContaining({
            message: "No podés editar otro perfil",
          }),
        }),
      );
    });

    it("throws SvelteKit 503 HttpError on 5xx, network, timeout, or parse errors", () => {
      for (const err of [
        Object.assign(new Error("HTTP error! status: 503"), { status: 503 }),
        Object.assign(new TypeError("fetch failed"), { kind: "network" }),
        Object.assign(new Error("Timeout"), { kind: "timeout" }),
      ]) {
        expect(() => handleLoaderError(err, msgs)).toThrowError(
          expect.objectContaining({
            status: 503,
            body: expect.objectContaining({
              message: BACKEND_UNAVAILABLE_MESSAGE,
            }),
          }),
        );
      }
    });
  });
});
