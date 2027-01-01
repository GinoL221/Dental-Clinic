import {
  test,
  expect,
  backendUrl,
  expectNoA11yViolations,
  readAuthToken,
} from "./fixtures/e2e.js";
import { LoginPage } from "./pages/login.js";
import { DIRECT_TREATMENT } from "./fixtures/e2e.js";

// This journey handles one-time credentials: never retain browser artifacts.
test.use({ trace: "off", screenshot: "off", video: "off" });

/**
 * Reception registers a patient, finds them and confirms who is calling.
 *
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').APIRequestContext} request
 */
async function attendPatient(page, request) {
  const dni = String(10_000_000 + Math.floor(Math.random() * 89_999_999));
  const email = `patient.${dni}@example.invalid`;
  const register = async () => {
    await page.goto("/reception/patients/add");
    await page.getByLabel(/DNI/).fill(dni);
    await page.getByLabel(/^Nombre/).fill("José Luis");
    await page.getByLabel(/Apellido/).fill("Núñez");
    await page.getByLabel(/Email/).fill(email);
    await page.getByLabel(/Teléfono/).fill("11 4444-2222");
    await page.getByRole("button", { name: "Registrar paciente" }).click();
  };

  await register();
  const panel = page.locator("#temporary-password-value");
  await expect(panel).toBeVisible();
  const signIn = await request.post(`${backendUrl()}/api/auth/login`, {
    data: { email, password: await panel.textContent() },
  });
  expect(signIn.status()).toBe(200);
  expect((await signIn.json()).mustChangePassword).toBe(true);
  // Copying is not possible here, so the first attempt only warns.
  const leave = page.getByRole("link", { name: "Ir a la búsqueda" });
  await leave.click();
  await expect(page.locator(".admin-leave-warning")).toBeVisible();
  await leave.click();
  await expect(page).toHaveURL(/\/reception\/patients$/);

  // The same data again is refused without saying which value is taken.
  await register();
  await expect(page.getByRole("alert")).toHaveText(
    /No se puede completar el alta con estos datos/,
  );

  await page.goto("/reception/patients");
  await page.getByLabel("DNI").fill(dni);
  await page.getByRole("button", { name: "Buscar por DNI" }).click();
  await expect(page.getByText("José Luis Núñez")).toBeVisible();
  await expect(page.getByText(`****${dni.slice(-4)}`)).toBeVisible();
  await expect(page.getByText(dni)).toHaveCount(0);
  await expect(page.getByText(email)).toHaveCount(0);
  await expectNoA11yViolations(page);

  await page.getByRole("link", { name: /Confirmar identidad/ }).click();
  // The search screen also has Nombre, Apellido and DNI during navigation.
  const confirm = page.getByRole("button", { name: "Confirmar identidad" });
  const identity = page.locator("form").filter({ has: confirm });
  const firstName = identity.getByLabel(/^Nombre/);
  const lastName = identity.getByLabel(/Apellido/);
  const documentNumber = identity.getByLabel(/DNI/);
  const address = identity.getByLabel(/Email/);
  await firstName.fill("jose");
  await lastName.fill("nuñez");
  await documentNumber.fill(dni);
  await address.fill("other@example.invalid");
  await expect(firstName).toHaveValue("jose");
  await expect(lastName).toHaveValue("nuñez");
  await expect(documentNumber).toHaveValue(dni);
  await expect(address).toHaveValue("other@example.invalid");
  await confirm.click();
  await expect(page.getByRole("alert")).toContainText(
    "No pudimos confirmar la identidad con esos datos",
  );
  await address.fill(email);
  await confirm.click();
  await expect(
    page.getByRole("heading", { name: "Identidad confirmada" }),
  ).toBeVisible();
  await expect(page.getByText("11 4444-2222")).toBeVisible();
  await expectNoA11yViolations(page);

  // The real identification opens the upcoming appointments, and survives a reload.
  await page.getByRole("link", { name: "Ver próximos turnos" }).click();
  await expect(page).toHaveURL(/\/reception\/patients\/\d+$/);
  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: "José Luis Núñez" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "No tiene próximos turnos" }),
  ).toBeVisible();

  // Far ahead, so it competes with no other journey.
  const day = new Date(Date.now() + 200 * 24 * 60 * 60 * 1000);
  await page.getByRole("link", { name: "Reservar turno" }).click();
  await page
    .getByLabel("Prestación")
    .selectOption({ label: `${DIRECT_TREATMENT} (45 min)` });
  await page.getByLabel("Franja").selectOption("AFTERNOON");
  await page.getByLabel("Desde el día").fill(day.toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Buscar horarios" }).click();
  const first = page.getByRole("group", { name: /13:00–13:45/ });
  await first.getByRole("radio").first().check();
  await page.getByLabel("Por teléfono").check();
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Reservar turno" }).click();
  await expect(page).toHaveURL(/\?booked=\d+$/);
  await expect(page.getByRole("status")).toContainText(
    /Turno reservado: .*13:00–13:45/,
  );
  await expect(page.locator("main").getByRole("listitem")).toHaveCount(1);
  await expect(page.getByText(email)).toHaveCount(0);
  await expectNoA11yViolations(page);
}

test("administration recovers a patient credential (S7)", async ({
  adminPage,
  page,
  request,
}) => {
  const dni = String(10_000_000 + Math.floor(Math.random() * 89_999_999));
  const email = `patient.reset.${dni}@example.invalid`;
  await adminPage.goto("/reception/patients/add");
  await adminPage.getByLabel(/DNI/).fill(dni);
  await adminPage.getByLabel(/^Nombre/).fill("Paciente");
  await adminPage.getByLabel(/Apellido/).fill("Prueba");
  await adminPage.getByLabel(/Email/).fill(email);
  await adminPage.getByLabel(/Teléfono/).fill("11 4444-2222");
  await adminPage.getByRole("button", { name: "Registrar paciente" }).click();
  const panel = adminPage.locator("#temporary-password-value");
  await expect(panel).toBeVisible();
  const oldPassword = await panel.textContent();
  const oldLogin = await request.post(`${backendUrl()}/api/auth/login`, {
    data: { email, password: oldPassword },
  });
  expect(oldLogin.status()).toBe(200);
  const oldToken = (await oldLogin.json()).token;
  expect(oldToken).toBeTruthy();
  // A patient cannot issue a credential, even for their own account.
  const profileResponse = await request.get(`${backendUrl()}/api/auth/me`, {
    headers: { Authorization: `Bearer ${oldToken}` },
  });
  const self = await profileResponse.json();
  expect(
    (
      await request.post(
        `${backendUrl()}/api/patients/${self.id}/temporary-password`,
        { headers: { Authorization: `Bearer ${oldToken}` } },
      )
    ).status(),
  ).toBe(403);
  const leave = adminPage.getByRole("link", { name: "Ir a la búsqueda" });
  await leave.click();
  await expect(adminPage.locator(".admin-leave-warning")).toBeVisible();
  await leave.click();
  await adminPage.goto("/patients");
  const row = adminPage.locator("tbody tr").filter({ hasText: email });
  await row.getByRole("button", { name: /Generar contraseña nueva/ }).click();
  await adminPage
    .getByRole("dialog")
    .getByRole("button", { name: "Generar", exact: true })
    .click();
  await expect(panel).toBeVisible();
  const newPassword = await panel.textContent();
  expect(newPassword).toBeTruthy();
  expect(
    (
      await request.get(`${backendUrl()}/api/auth/me`, {
        headers: { Authorization: `Bearer ${oldToken}` },
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await request.post(`${backendUrl()}/api/auth/login`, {
        data: { email, password: oldPassword },
      })
    ).status(),
  ).toBe(401);
  const newLogin = await request.post(`${backendUrl()}/api/auth/login`, {
    data: { email, password: newPassword },
  });
  expect(newLogin.status()).toBe(200);
  expect((await newLogin.json()).mustChangePassword).toBe(true);
  const login = new LoginPage(page);
  await login.goto();
  await login.login(email, newPassword || "");
  await expect(page).toHaveURL(/\/users\/change-password/);
  await page.locator("#currentPassword").fill(newPassword || "");
  await page.locator("#newPassword").fill("SyntheticPatientFinal456!");
  await page.locator("#confirmPassword").fill("SyntheticPatientFinal456!");
  await page.getByRole("button", { name: "Guardar nueva contraseña" }).click();
  await expect(page).toHaveURL(/\/appointments/);
});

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
    page.getByRole("heading", { level: 1, name: "Agenda de hoy" }),
  ).toBeVisible();
  await expectNoA11yViolations(page);
  const mainLinks = page.locator(".navbar-nav.mx-lg-auto a");
  await expect(mainLinks).toHaveCount(2);
  await expect(mainLinks.nth(0)).toHaveAttribute("href", "/reception");
  await expect(mainLinks.nth(1)).toHaveAttribute("href", "/reception/patients");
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

  await attendPatient(page, request);
  // The chosen password works before the reset, so its later refusal proves it.
  expect(
    (
      await request.post(`${backendUrl()}/api/auth/login`, {
        data: { email, password: firstPassword },
      })
    ).status(),
  ).toBe(200);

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
