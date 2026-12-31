import { test, expect, backendUrl, readAuthToken } from "./fixtures/e2e.js";
import { LoginPage } from "./pages/login.js";

// This journey handles one-time credentials: never retain browser artifacts.
test.use({ trace: "off", screenshot: "off", video: "off" });

test("reception account creation, restricted access and credential recovery", async ({
  adminPage,
  page,
  request,
}) => {
  const email = `reception.${Date.now()}${Math.floor(Math.random() * 100000)}@example.invalid`;
  const firstPassword = "SyntheticFirst123!";
  const finalPassword = "SyntheticFinal456!";
  const login = new LoginPage(page);

  await adminPage.goto("/receptionists/add");
  await adminPage.locator("#firstName").fill("Prueba");
  await adminPage.locator("#lastName").fill("Recepcion");
  await adminPage.locator("#email").fill(email);
  await adminPage.getByRole("button", { name: "Crear cuenta" }).click();
  const passwordPanel = adminPage.locator("#temporary-password-value");
  await expect(passwordPanel).toBeVisible();
  const temporaryPassword = await passwordPanel.textContent();
  expect(Boolean(temporaryPassword)).toBe(true);

  await login.goto();
  await login.login(email, temporaryPassword || "");
  await expect(page).toHaveURL(/\/users\/change-password/);
  await page.goto("/reception");
  await expect(page).toHaveURL(/\/users\/change-password/);

  /** @param {string} current @param {string} next */
  async function rotate(current, next) {
    await page.locator("#currentPassword").fill(current);
    await page.locator("#newPassword").fill(next);
    await page.locator("#confirmPassword").fill(next);
    await page
      .getByRole("button", { name: "Guardar nueva contraseña" })
      .click();
    await expect(page).toHaveURL(/\/reception$/);
  }
  await rotate(temporaryPassword || "", firstPassword);
  await expect(
    page.getByText("La agenda del día todavía no está disponible"),
  ).toBeVisible();
  const mainLinks = page.locator(".navbar-nav.mx-lg-auto a");
  await expect(mainLinks).toHaveCount(1);
  await expect(mainLinks.first()).toHaveAttribute("href", "/reception");
  const token = await readAuthToken(page);
  expect(Boolean(token)).toBe(true);
  const headers = { Authorization: `Bearer ${token}` };
  for (const path of [
    "/appointments",
    "/patients",
    "/dentists",
    "/dashboard",
    "/receptionists",
  ]) {
    const response = await page.goto(path);
    expect(response?.status(), `frontend ${path}`).toBe(403);
  }
  for (const path of [
    "/api/appointments",
    "/api/patients",
    "/api/dentists",
    "/api/dashboard/snapshot",
    "/api/receptionists",
  ]) {
    const response = await request.get(`${backendUrl()}${path}`, { headers });
    expect(response.status(), `backend ${path}`).toBe(403);
  }

  // Trigger the unsaved-key warning without putting a secret on the clipboard.
  await adminPage.getByRole("button", { name: "Registrar otro" }).click();
  await expect(
    adminPage.getByText(/Todavía no copiaste la clave temporal/),
  ).toBeVisible();
  await adminPage.getByRole("link", { name: "Ir al listado" }).click();
  const row = adminPage.locator("tbody tr").filter({ hasText: email });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: /Generar contraseña nueva/ }).click();
  await adminPage
    .getByRole("dialog")
    .getByRole("button", { name: "Generar", exact: true })
    .click();
  await expect(passwordPanel).toBeVisible();
  const resetPassword = await passwordPanel.textContent();
  expect(Boolean(resetPassword)).toBe(true);

  expect(
    (await request.get(`${backendUrl()}/api/auth/me`, { headers })).status(),
  ).toBe(401);
  expect(
    (
      await request.post(`${backendUrl()}/api/auth/login`, {
        data: { email, password: firstPassword },
      })
    ).status(),
  ).toBe(401);
  await page.context().clearCookies();
  await login.goto();
  await login.login(email, resetPassword || "");
  await expect(page).toHaveURL(/\/users\/change-password/);
  await rotate(resetPassword || "", finalPassword);
  await page.context().clearCookies();
  await login.goto();
  await login.login(email, finalPassword);
  await expect(page).toHaveURL(/\/reception$/);
  const freshToken = await readAuthToken(page);
  const profile = await request.get(`${backendUrl()}/api/auth/me`, {
    headers: { Authorization: `Bearer ${freshToken}` },
  });
  expect(profile.status()).toBe(200);
  expect((await profile.json()).mustChangePassword).toBe(false);
});
