import { describe, it, expect } from "vitest";
import { requireSession, BACKEND_UNAVAILABLE_MESSAGE } from "./sessionGuard.js";

describe("requireSession", () => {
  it("throws 503 HttpError when backendUnavailable is true (even when user/authToken are null)", () => {
    expect(() =>
      requireSession(
        { user: null, authToken: null, backendUnavailable: true },
        new URL("http://localhost/dashboard"),
      ),
    ).toThrowError(
      expect.objectContaining({
        status: 503,
        body: expect.objectContaining({ message: BACKEND_UNAVAILABLE_MESSAGE }),
      }),
    );
  });

  it("redirects to /login preserving safe redirectTo when unauthenticated", () => {
    expect(() =>
      requireSession(
        { user: null, authToken: null, backendUnavailable: false },
        new URL("http://localhost/appointments/edit/42?tab=1"),
      ),
    ).toThrowError(
      expect.objectContaining({
        status: 303,
        location: "/login?redirectTo=%2Fappointments%2Fedit%2F42%3Ftab%3D1",
      }),
    );
  });

  it("redirects to /login when url is omitted or root", () => {
    expect(() => requireSession({ user: null, authToken: null })).toThrowError(
      expect.objectContaining({
        status: 303,
        location: "/login",
      }),
    );
  });

  it("returns user and authToken when session is valid", () => {
    const user = {
      id: 1,
      firstName: "Admin",
      lastName: "User",
      email: "admin@clinic.com",
      role: /** @type {const} */ ("ADMIN"),
    };
    expect(
      requireSession({ user, authToken: "jwt-123", backendUnavailable: false }),
    ).toEqual({
      user,
      authToken: "jwt-123",
    });
  });
});
