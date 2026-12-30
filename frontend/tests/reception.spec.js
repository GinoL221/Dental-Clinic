import { test, expect } from "@playwright/test";

const BACKEND = `http://127.0.0.1:${process.env.E2E_BACKEND_PORT || 8080}`;

/** @param {import('@playwright/test').Page} page */
async function signIn(page, email = "admin@dentalclinic.com") {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", "Admin123!");
  await page.click('.auth-form button[type="submit"]');
}

/** @param {import('@playwright/test').Page} page */
function overflows(page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
}

// Both tests share the mock's reception state.
test.describe.configure({ mode: "serial" });

test.describe("Rol de recepción", () => {
  test.beforeAll(async ({ request }) => {
    await request.post(`${BACKEND}/api/__test/reset-reception`);
  });

  test("ADMIN crea una cuenta y ve la clave temporal una sola vez", async ({
    page,
  }) => {
    await signIn(page);
    await expect(page).toHaveURL(/\/dashboard/);
    await page.getByRole("link", { name: "Recepción", exact: true }).click();
    await expect(
      page.getByText("Todavía no hay cuentas de recepción"),
    ).toBeVisible();

    await page.getByRole("link", { name: "Agregar recepcionista" }).click();
    await page.fill("#firstName", "Rocío");
    await page.fill("#lastName", "Sosa");
    await page.fill("#email", "reception@dentalclinic.com");
    await page.getByRole("button", { name: "Crear cuenta" }).click();

    await expect(page.getByText("TempPass!12345")).toBeVisible();
    expect(page.url()).not.toContain("TempPass");
    const stored = await page.evaluate(() =>
      JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
    );
    expect(stored).not.toContain("TempPass");

    // Leaving before copying warns once and keeps the password on screen.
    const toList = page.getByRole("link", {
      name: "Ir al listado",
    });
    await toList.click();
    await expect(page.locator(".admin-leave-warning")).toBeVisible();
    await toList.click();
    await expect(page).toHaveURL(/\/receptionists$/);
    await expect(
      page.getByRole("cell", { name: "reception@dentalclinic.com" }),
    ).toBeVisible();
    await expect(page.getByText("TempPass!12345")).toHaveCount(0);
  });

  test("recepción cambia la clave temporal, llega a su inicio y no abre otras pantallas", async ({
    page,
  }) => {
    await signIn(page, "reception@dentalclinic.com");
    await expect(page).toHaveURL(/\/users\/change-password/);
    await page.fill("#currentPassword", "Admin123!");
    await page.fill("#newPassword", "nueva-clave");
    await page.fill("#confirmPassword", "nueva-clave");
    await page
      .getByRole("button", { name: "Guardar nueva contraseña" })
      .click();

    await expect(page).toHaveURL(/\/reception$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Hola, Rocío",
    );
    await expect(
      page.locator("header .navbar-nav").first().getByRole("link"),
    ).toHaveText(["Inicio"]);

    for (const path of [
      "/dashboard",
      "/appointments",
      "/appointments/add",
      "/patients",
      "/dentists",
      "/receptionists",
    ]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(403);
    }

    await page.goto("/");
    await expect(page).toHaveURL(/\/reception$/);
    await page.setViewportSize({ width: 320, height: 740 });
    expect(await overflows(page)).toBe(false);
  });
});
