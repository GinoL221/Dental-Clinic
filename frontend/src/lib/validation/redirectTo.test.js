import { describe, it, expect } from "vitest";
import {
  sanitizeRedirectTarget,
  buildLoginRedirectUrl,
  isAllowedRedirectForRole,
} from "./redirectTo.js";

describe("redirectTo validation", () => {
  describe("sanitizeRedirectTarget", () => {
    it("accepts safe internal relative paths with query strings", () => {
      expect(sanitizeRedirectTarget("/appointments/edit/42")).toBe(
        "/appointments/edit/42",
      );
      expect(
        sanitizeRedirectTarget("/dashboard?from=2026-01-01&dentistId=2"),
      ).toBe("/dashboard?from=2026-01-01&dentistId=2");
    });

    it("rejects external, protocol-relative, encoded-slash, backslash, and control-char URLs", () => {
      expect(sanitizeRedirectTarget("https://evil.example/phish")).toBeNull();
      expect(sanitizeRedirectTarget("http://evil.example")).toBeNull();
      expect(sanitizeRedirectTarget("//evil.example/path")).toBeNull();
      expect(sanitizeRedirectTarget("///evil.example/path")).toBeNull();
      expect(sanitizeRedirectTarget("/\\evil.example")).toBeNull();
      expect(sanitizeRedirectTarget("/%2f/evil.example")).toBeNull();
      expect(sanitizeRedirectTarget("/%5cevil.example")).toBeNull();
      expect(sanitizeRedirectTarget("/a/..//evil.example")).toBeNull();
      expect(sanitizeRedirectTarget("\r\n/appointments")).toBeNull();
      expect(
        sanitizeRedirectTarget("/appointments\r\nSet-Cookie: a=b"),
      ).toBeNull();
      expect(sanitizeRedirectTarget("/appointments\x07")).toBeNull();
      expect(sanitizeRedirectTarget("javascript:alert(1)")).toBeNull();
      expect(sanitizeRedirectTarget("relative/no-leading-slash")).toBeNull();
      expect(sanitizeRedirectTarget("")).toBeNull();
      expect(sanitizeRedirectTarget(null)).toBeNull();
      expect(sanitizeRedirectTarget(undefined)).toBeNull();
    });

    it("rejects auth-loop and /api destinations case-insensitively", () => {
      expect(sanitizeRedirectTarget("/login")).toBeNull();
      expect(sanitizeRedirectTarget("/LOGIN")).toBeNull();
      expect(
        sanitizeRedirectTarget("/login?redirectTo=%2Fdashboard"),
      ).toBeNull();
      expect(sanitizeRedirectTarget("/users/register")).toBeNull();
      expect(sanitizeRedirectTarget("/users/logout")).toBeNull();
      expect(sanitizeRedirectTarget("/api")).toBeNull();
      expect(
        sanitizeRedirectTarget(
          "/api/appointments/availability?dentistId=5&date=2026-12-28",
        ),
      ).toBeNull();
    });
  });

  describe("isAllowedRedirectForRole", () => {
    it("enforces role-appropriate destinations with exact segment matching", () => {
      expect(isAllowedRedirectForRole("/dashboard", "ADMIN")).toBe(true);
      expect(isAllowedRedirectForRole("/dashboard", "PATIENT")).toBe(false);
      expect(isAllowedRedirectForRole("/dashboard", "DENTIST")).toBe(false);
      expect(isAllowedRedirectForRole("/patients/add", "ADMIN")).toBe(true);
      expect(isAllowedRedirectForRole("/patients/add", "DENTIST")).toBe(false);
      expect(isAllowedRedirectForRole("/dentists/add", "PATIENT")).toBe(false);
      expect(isAllowedRedirectForRole("/patients", "PATIENT")).toBe(false);
      expect(isAllowedRedirectForRole("/patients", "DENTIST")).toBe(true);
      expect(isAllowedRedirectForRole("/patients/edit/6", "PATIENT")).toBe(
        true,
      );
      expect(isAllowedRedirectForRole("/appointments/edit/42", "PATIENT")).toBe(
        false,
      );
      expect(isAllowedRedirectForRole("/appointments/edit/42", "DENTIST")).toBe(
        true,
      );
      expect(isAllowedRedirectForRole("/appointments", "PATIENT")).toBe(true);
    });
  });

  describe("reception role redirects", () => {
    it("allows RECEPTIONIST only its home and the password screen", () => {
      for (const target of ["/reception", "/users/change-password"]) {
        expect(isAllowedRedirectForRole(target, "RECEPTIONIST")).toBe(true);
      }
      for (const target of [
        "/appointments",
        "/appointments/add",
        "/patients",
        "/patients/edit/5",
        "/dentists",
        "/dashboard",
        "/receptionists",
        "/reception-x",
      ]) {
        expect(isAllowedRedirectForRole(target, "RECEPTIONIST")).toBe(false);
      }
    });

    it("keeps the reception screens closed to the other roles", () => {
      for (const role of ["DENTIST", "PATIENT"]) {
        expect(isAllowedRedirectForRole("/reception", role)).toBe(false);
        expect(isAllowedRedirectForRole("/receptionists/add", role)).toBe(
          false,
        );
      }
      expect(isAllowedRedirectForRole("/reception", "ADMIN")).toBe(false);
      for (const target of [
        "/reception/patients",
        "/reception/patients/add",
        "/reception/patients/identify",
      ]) {
        expect(isAllowedRedirectForRole(target, "ADMIN")).toBe(true);
        expect(isAllowedRedirectForRole(target, "RECEPTIONIST")).toBe(true);
        expect(isAllowedRedirectForRole(target, "DENTIST")).toBe(false);
        expect(isAllowedRedirectForRole(target, "PATIENT")).toBe(false);
      }
      expect(isAllowedRedirectForRole("/receptionists/add", "ADMIN")).toBe(
        true,
      );
    });

    it("keeps the treatment catalogue to administration", () => {
      for (const target of [
        "/treatments",
        "/treatments/add",
        "/treatments/edit/5",
      ]) {
        expect(isAllowedRedirectForRole(target, "ADMIN")).toBe(true);
        for (const role of ["DENTIST", "PATIENT", "RECEPTIONIST", "OTHER"]) {
          expect(isAllowedRedirectForRole(target, role)).toBe(false);
        }
      }
    });

    it("does not give an unknown role another role's destinations", () => {
      expect(isAllowedRedirectForRole("/appointments", "OTHER")).toBe(false);
      expect(isAllowedRedirectForRole("/appointments", undefined)).toBe(false);
    });
  });

  describe("buildLoginRedirectUrl", () => {
    it("encodes guarded pathname and search params", () => {
      expect(
        buildLoginRedirectUrl(
          new URL("http://localhost/appointments/edit/42?tab=1"),
        ),
      ).toBe("/login?redirectTo=%2Fappointments%2Fedit%2F42%3Ftab%3D1");
    });

    it("falls back to /login when target is unsafe or auth-loop", () => {
      expect(buildLoginRedirectUrl(new URL("http://localhost/login"))).toBe(
        "/login",
      );
      expect(buildLoginRedirectUrl(new URL("http://localhost/"))).toBe(
        "/login",
      );
    });
  });
});
