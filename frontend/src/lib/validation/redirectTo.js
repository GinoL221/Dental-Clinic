const AUTH_LOOP_PREFIXES = [
  "/login",
  "/users/register",
  "/users/logout",
  "/api",
];
// eslint-disable-next-line no-control-regex -- intentionally rejects all ASCII C0 controls, DEL, and backslash
const UNSAFE_CONTROL_OR_BACKSLASH = /[\u0000-\u001f\u007f\\]/;
const ENCODED_SLASH_OR_BACKSLASH = /%(?:2f|5c)/i;

/**
 * Matches a pathname against an exact route prefix segment (`/foo` or `/foo/...`),
 * never a sibling prefix like `/foo-bar`.
 *
 * @param {string} pathname
 * @param {string} prefix
 * @returns {boolean}
 */
function matchesSegmentPrefix(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Validates that a post-login redirect target is a safe internal relative path
 * (same-origin, single leading slash, no control chars, encoded slashes, or auth loops).
 * Returns the normalized `pathname + search` string, or `null` if rejected.
 *
 * @param {string | null | undefined} raw
 * @returns {string | null}
 */
export function sanitizeRedirectTarget(raw) {
  if (typeof raw !== "string") return null;
  if (UNSAFE_CONTROL_OR_BACKSLASH.test(raw)) return null;

  const candidate = raw.trim();
  if (!candidate || !candidate.startsWith("/")) return null;
  if (
    candidate.startsWith("//") ||
    ENCODED_SLASH_OR_BACKSLASH.test(candidate)
  ) {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(candidate, "http://internal.invalid");
  } catch {
    return null;
  }

  if (parsed.origin !== "http://internal.invalid") return null;
  if (!parsed.pathname.startsWith("/") || parsed.pathname.startsWith("//")) {
    return null;
  }

  const normalizedPath = parsed.pathname.toLowerCase();
  const isAuthLoop = AUTH_LOOP_PREFIXES.some((prefix) =>
    matchesSegmentPrefix(normalizedPath, prefix),
  );
  if (isAuthLoop) return null;

  return `${parsed.pathname}${parsed.search}`;
}

/**
 * Checks whether a sanitized internal redirect path is appropriate for the
 * authenticated user's role so login does not immediately bounce them into 403.
 *
 * @param {string} target
 * @param {string | null | undefined} role
 * @returns {boolean}
 */
export function isAllowedRedirectForRole(target, role) {
  const pathname = target.split("?")[0].toLowerCase();

  // Roles outside the clinical flows only reach the screens listed here.
  if (role !== "ADMIN" && role !== "DENTIST" && role !== "PATIENT") {
    return (
      matchesSegmentPrefix(pathname, "/users/change-password") ||
      (role === "RECEPTIONIST" && matchesSegmentPrefix(pathname, "/reception"))
    );
  }
  if (matchesSegmentPrefix(pathname, "/reception")) {
    // Administration shares the patient screens, not the reception home.
    return (
      role === "ADMIN" && matchesSegmentPrefix(pathname, "/reception/patients")
    );
  }
  if (matchesSegmentPrefix(pathname, "/receptionists")) {
    return role === "ADMIN";
  }
  if (matchesSegmentPrefix(pathname, "/treatments")) {
    return role === "ADMIN";
  }
  if (matchesSegmentPrefix(pathname, "/dashboard")) {
    return role === "ADMIN";
  }
  if (
    matchesSegmentPrefix(pathname, "/patients/add") ||
    matchesSegmentPrefix(pathname, "/dentists/add")
  ) {
    return role === "ADMIN";
  }
  if (
    pathname === "/patients" ||
    matchesSegmentPrefix(pathname, "/dentists/edit") ||
    matchesSegmentPrefix(pathname, "/appointments/edit")
  ) {
    return role === "ADMIN" || role === "DENTIST";
  }

  return true;
}

/**
 * Builds the `/login` redirect location preserving a safe internal destination.
 *
 * @param {URL | null | undefined} url
 * @returns {string}
 */
export function buildLoginRedirectUrl(url) {
  if (!url) return "/login";
  const target = sanitizeRedirectTarget(`${url.pathname}${url.search || ""}`);
  if (!target || target === "/") return "/login";
  return `/login?redirectTo=${encodeURIComponent(target)}`;
}
