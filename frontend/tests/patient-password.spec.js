import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.use({ trace: "off", screenshot: "off", video: "off" });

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
