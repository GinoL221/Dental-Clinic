// Automated WCAG 2.0/2.1 A/AA accessibility audit across primary routes and
// interactive dialogs using @axe-core/playwright.
import {
  test,
  expect,
  backendUrl,
  readAuthToken,
  expectNoA11yViolations,
} from "./fixtures/e2e.js";
import { ListPage } from "./pages/lists.js";

test("public routes (/, /login, and /users/register) have zero WCAG A/AA violations", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("main h1")).toBeVisible();
  await expectNoA11yViolations(page);

  await page.goto("/login");
  await expect(page.locator("#email")).toBeVisible();
  await expectNoA11yViolations(page);

  await page.goto("/users/register");
  await expect(page.locator("#firstName")).toBeVisible();
  await expectNoA11yViolations(page);
});

test("authenticated admin views (/dashboard, /patients, /dentists, /appointments, /appointments/add) have zero WCAG A/AA violations", async ({
  adminPage,
}) => {
  const routes = [
    "/dashboard",
    "/patients",
    "/dentists",
    "/appointments",
    "/appointments/add",
  ];

  for (const route of routes) {
    await adminPage.goto(route);
    await expect(adminPage.locator("main, h1").first()).toBeVisible();
    await expectNoA11yViolations(adminPage);
  }
});

test("open delete ConfirmDialog has zero WCAG A/AA violations", async ({
  adminPage,
}) => {
  const list = new ListPage(adminPage, "/patients");
  await list.goto();

  await list.row(0).locator('button[title="Eliminar"]').click();
  const dialog = adminPage.getByRole("dialog");
  await expect(dialog).toBeVisible();

  await expectNoA11yViolations(adminPage);

  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toBeHidden();
});

test("authenticated patient views (/, /appointments, /appointments/add, /dentists, /patients/edit/{id}) and cancel dialog have zero WCAG A/AA violations", async ({
  nonAdminPage,
}) => {
  const token = await readAuthToken(nonAdminPage);
  expect(token).toBeTruthy();
  const meRes = await nonAdminPage.request.get(`${backendUrl()}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(meRes.ok()).toBe(true);
  const me = await meRes.json();
  const patientId = me.id;

  const routes = [
    "/",
    "/appointments",
    "/appointments/add",
    "/dentists",
    `/patients/edit/${patientId}`,
  ];

  for (const route of routes) {
    await nonAdminPage.goto(route);
    await expect(nonAdminPage.locator("main, h1").first()).toBeVisible();
    await expectNoA11yViolations(nonAdminPage);
  }

  await nonAdminPage.goto("/appointments");
  const cancelBtn = nonAdminPage
    .getByRole("button", { name: /Cancelar turno/i })
    .first();
  if (await cancelBtn.isVisible()) {
    await cancelBtn.click();
    const dialog = nonAdminPage.locator("dialog.patient-dialog");
    await expect(dialog).toBeVisible();
    await expectNoA11yViolations(nonAdminPage);
    await dialog.getByRole("button", { name: "Mantener turno" }).click();
    await expect(dialog).toBeHidden();
  }
});

test("authenticated dentist views (/, /appointments, /patients, /appointments/add, /dentists/edit/{id}) and cancel dialog have zero WCAG A/AA violations", async ({
  dentistPage,
}) => {
  const token = await readAuthToken(dentistPage);
  expect(token).toBeTruthy();
  const meRes = await dentistPage.request.get(`${backendUrl()}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(meRes.ok()).toBe(true);
  const me = await meRes.json();
  const dentistId = me.id;

  const routes = [
    "/",
    "/appointments",
    "/patients",
    "/appointments/add",
    `/dentists/edit/${dentistId}`,
  ];

  for (const route of routes) {
    await dentistPage.goto(route);
    await expect(dentistPage.locator("main, h1").first()).toBeVisible();
    await expectNoA11yViolations(dentistPage);
  }

  await dentistPage.goto("/appointments");
  const cancelBtn = dentistPage
    .getByRole("button", { name: /Cancelar turno/i })
    .first();
  if (await cancelBtn.isVisible()) {
    await cancelBtn.click();
    const dialog = dentistPage.locator("dialog.dentist-dialog");
    await expect(dialog).toBeVisible();
    await expectNoA11yViolations(dentistPage);
    await dialog.getByRole("button", { name: "Mantener turno" }).click();
    await expect(dialog).toBeHidden();
  }
});
