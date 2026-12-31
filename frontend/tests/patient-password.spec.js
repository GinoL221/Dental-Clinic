import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.use({ trace: "off", screenshot: "off", video: "off" });

// S1: hold the actual action response after the server has answered, not the
// request itself. This makes the vulnerable interval deterministic.
/** @param {import('@playwright/test').Page} page */
async function holdResetAnswer(page) {
  let release = () => {};
  let arrived = () => {};
  let delivered = () => {};
  const gate = new Promise((resolve) => (release = () => resolve(undefined)));
  const answerReady = new Promise(
    (resolve) => (arrived = () => resolve(undefined)),
  );
  const answerDelivered = new Promise(
    (resolve) => (delivered = () => resolve(undefined)),
  );
  await page.route("**/patients?/resetPassword", async (route) => {
    const response = await route.fetch();
    arrived();
    await gate;
    try {
      await route.fulfill({ response });
    } finally {
      delivered();
    }
  });
  return { release, answerReady, answerDelivered };
}

/** @param {import('@playwright/test').Page} page */
async function startPendingReset(page) {
  await page.goto("/login");
  await page.fill("#email", "admin@dentalclinic.com");
  await page.fill("#password", "Admin123!");
  await page.click('.auth-form button[type="submit"]');
  await expect(page).toHaveURL(/\/dashboard/);
  await page.getByRole("link", { name: "Pacientes", exact: true }).click();
  await expect(page).toHaveURL(/\/patients$/);
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  const held = await holdResetAnswer(page);
  await page
    .getByRole("button", { name: "Generar contraseña nueva para Juan Pérez" })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Generar", exact: true })
    .click();
  await held.answerReady;
  await expect(
    page.getByRole("button", { name: "Generando..." }),
  ).toBeVisible();
  return held;
}

test("S1 warns on back while the answer is pending; staying receives the password", async ({
  page,
}, testInfo) => {
  const held = await startPendingReset(page);
  try {
    await page.evaluate(() => history.back());
    const warning = page.getByRole("dialog").getByRole("alert");
    await expect(warning).toContainText(/contraseña|clave/i);
    await expect(page).toHaveURL(/\/patients$/);
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(warning).toBeInViewport({ ratio: 1 });
      await page.getByRole("dialog").screenshot({
        path: testInfo.outputPath(`pending-${width}.png`),
        animations: "disabled",
      });
    }
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    held.release();
    await held.answerDelivered;
    await expect(page.locator("#temporary-password-value")).toHaveText(
      "SyntheticReset123!",
    );
    // The existing, distinct un-copied-password guard still applies afterwards.
    await page.getByRole("button", { name: "Volver al listado" }).click();
    await expect(page.locator(".admin-leave-warning")).toContainText(
      /Todavía no copiaste/,
    );
  } finally {
    held.release();
  }
});

test("S1 deliberate back exit discards an answer delivered after leaving", async ({
  page,
}) => {
  const held = await startPendingReset(page);
  try {
    await page.evaluate(() => history.back());
    await expect(page.getByRole("alert")).toContainText(/contraseña|clave/i);
    await expect(page).toHaveURL(/\/patients$/);
    await page.evaluate(() => history.back());
    await expect(page).toHaveURL(/\/dashboard$/);
    held.release();
    await held.answerDelivered;
    await page.getByRole("link", { name: "Pacientes", exact: true }).click();
    await expect(page).toHaveURL(/\/patients$/);
    await expect(page.locator("#temporary-password-value")).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Contraseña nueva generada" }),
    ).toHaveCount(0);
  } finally {
    held.release();
  }
});

test("S8 an answer arriving during the exit does not bring the list back", async ({
  page,
}) => {
  const held = await startPendingReset(page);
  let openDashboard = () => {};
  const dashboardGate = new Promise(
    (resolve) => (openDashboard = () => resolve(undefined)),
  );
  try {
    // Hold the destination's data so the exit is allowed but not finished.
    await page.route("**/dashboard/__data.json*", async (route) => {
      await dashboardGate;
      await route.continue();
    });
    await page.evaluate(() => history.back());
    await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
    const dashboardRequested = page.waitForRequest("**/dashboard/__data.json*");
    await page.evaluate(() => history.back());
    await dashboardRequested;
    held.release();
    await held.answerDelivered;
    // The list is still mounted and has handled the answer before the exit ends.
    await expect(page.locator("#temporary-password-value")).toBeVisible();
    openDashboard();
    await expect(
      page.getByRole("heading", { name: "Dashboard", level: 1, exact: true }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.locator("#temporary-password-value")).toHaveCount(0);
  } finally {
    openDashboard();
    held.release();
  }
});

test("S1 pending reset requests the browser unload confirmation", async ({
  page,
}) => {
  const held = await startPendingReset(page);
  try {
    // A dismissed reload never commits a new document for page.reload() to await.
    const confirmation = page.waitForEvent("dialog").then(async (dialog) => {
      const type = dialog.type();
      await dialog.dismiss();
      return type;
    });
    await page.evaluate(() => window.location.reload());
    expect(await confirmation).toBe("beforeunload");
    await expect(page).toHaveURL(/\/patients$/);
    held.release();
    await held.answerDelivered;
    await expect(page.locator("#temporary-password-value")).toHaveText(
      "SyntheticReset123!",
    );
  } finally {
    held.release();
  }
});

test("ADMIN reset preserves the list and guards the one-time password (S7)", async ({
  page,
}, testInfo) => {
  await page.goto("/login");
  await page.fill("#email", "admin@dentalclinic.com");
  await page.fill("#password", "Admin123!");
  await page.click('.auth-form button[type="submit"]');
  await expect(page).toHaveURL(/\/dashboard/);
  const response = await page.goto("/patients");
  expect(response?.headers()["cache-control"]).toContain("no-store");
  const action = page.getByRole("button", {
    name: "Generar contraseña nueva para Juan Pérez",
  });
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(action).toBeVisible();
    expect((await action.boundingBox())?.width).toBeGreaterThan(130);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await action.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Juan Pérez");
    if (width === 1280)
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({
      path: testInfo.outputPath(`dialog-${width}.png`),
      animations: "disabled",
    });
    await page.keyboard.press("Escape");
    await expect(action).toBeFocused();
  }
  await action.click();
  const post = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      res.url().includes("?/resetPassword"),
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Generar", exact: true })
    .click();
  expect((await post).headers()["cache-control"]).toContain("no-store");
  await expect(page.locator("#temporary-password-value")).toHaveText(
    "SyntheticReset123!",
  );
  await expect(
    page.getByRole("heading", { name: "Contraseña nueva generada" }),
  ).toBeFocused();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`result-${width}.png`),
      mask: [page.locator("#temporary-password-value")],
      animations: "disabled",
    });
  }
  await page.getByRole("button", { name: "Volver al listado" }).click();
  await expect(page.locator(".admin-leave-warning")).toBeVisible();
  await page.getByRole("button", { name: "Volver al listado" }).click();
  await expect(action).toBeFocused();
  await expect(
    page.getByRole("link", { name: "Editar paciente Juan Pérez" }),
  ).toBeVisible();
});
