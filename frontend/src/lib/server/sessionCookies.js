/**
 * Stores the session exactly the same way for login and demo registration: the
 * JWT only ever lives in httpOnly cookies.
 *
 * @param {import('@sveltejs/kit').Cookies} cookies
 * @param {URL} url
 * @param {{ token: string, role: string, email: string }} session
 */
export function setSessionCookies(cookies, url, { token, role, email }) {
  const options = {
    path: "/",
    httpOnly: true,
    maxAge: 36000, // 10 hours, matches JWT expiry
    sameSite: /** @type {const} */ ("lax"),
    secure: url.protocol === "https:",
  };

  cookies.set("authToken", token, options);
  cookies.set("userRole", role, options);
  cookies.set("userEmail", email, options);
}
