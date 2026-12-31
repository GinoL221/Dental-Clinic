import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";

const BACKEND = `http://127.0.0.1:${process.env.E2E_BACKEND_PORT || 8080}`;
const WIDTHS = [1280, 390, 320];

/** @param {import('@playwright/test').Page} page */
async function signIn(page) {
  await page.goto("/login");
  await page.fill("#email", "catalogue@dentalclinic.com");
  await page.fill("#password", "Admin123!");
  await page.click('.auth-form button[type="submit"]');
  await expect(page).toHaveURL(/\/dashboard/);
}

/**
 * At each width: no horizontal scroll, every visible control at least 44px
 * tall, no axe violation, and a screenshot when a directory is asked for.
 *
 * @param {import('@playwright/test').Page} page
 * @param {string} name
 */
async function review(page, name) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
      `${name} overflows at ${width}px`,
    ).toBeLessThanOrEqual(0);
    const short = await page
      .locator(
        "main .btn, main select, main input[type=text], main .admin-choice",
      )
      .evaluateAll((elements) =>
        elements
          .filter((el) => {
            const { height } = el.getBoundingClientRect();
            return height > 0 && height < 44;
          })
          .map((el) => el.textContent?.trim() || el.id),
      );
    expect(short, `${name} small targets at ${width}px`).toEqual([]);
    expect(
      (await new AxeBuilder({ page }).analyze()).violations,
      `${name} at ${width}px`,
    ).toEqual([]);
    if (process.env.TREATMENT_SHOTS_DIR) {
      await page.screenshot({
        path: `${process.env.TREATMENT_SHOTS_DIR}/${name}-${width}.png`,
        fullPage: true,
        animations: "disabled",
      });
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

/** Operates a control with the keyboard alone. */
async function press(
  /** @type {import('@playwright/test').Locator} */ control,
  key = "Space",
) {
  await control.focus();
  await control.press(key);
}

// These tests share the mock's catalogue.
test.describe.configure({ mode: "serial" });

test.describe("Catálogo de prestaciones", () => {
  test("de vacío a creada, habilitada, deshabilitada y desactivada", async ({
    page,
    request,
  }) => {
    await request.post(`${BACKEND}/api/__test/reset-catalogue`);
    await signIn(page);

    await page.locator(".user-dropdown > button").click();
    await page.getByRole("link", { name: "Prestaciones", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Todavía no hay prestaciones" }),
    ).toBeVisible();
    await review(page, "empty");

    await press(
      page.getByRole("link", { name: "Agregar prestación" }),
      "Enter",
    );
    await expect(page).toHaveURL(/\/treatments\/add$/);
    const name = page.getByLabel(/^Nombre/);
    const create = page.getByRole("button", { name: "Crear prestación" });
    const direct = page.getByRole("checkbox", {
      name: "Admite reserva directa",
    });
    const minutes = (/** @type {number} */ value) =>
      page.getByRole("checkbox", { name: `${value} min` });
    await name.fill("Falla");
    await page
      .getByLabel(/^Especialidad/)
      .selectOption({ label: "Ortodoncia" });
    await press(minutes(60));
    await press(minutes(90));
    await press(direct);
    await expect(page.locator("#direct-conflict")).toContainText(
      "admite una sola duración",
    );
    await review(page, "add-conflict");

    // An uncertain answer claims nothing and keeps what was typed.
    await press(direct);
    await press(create, "Enter");
    const banner = page.locator(".auth-card > [role=alert]");
    await expect(banner).toContainText(
      "No pudimos confirmar si la prestación se creó",
    );
    await expect(banner).toBeFocused();
    await expect(name).toHaveValue("Falla");
    await expect(minutes(90)).toBeChecked();
    await expect(page.getByLabel(/^Especialidad/)).toHaveValue("3");

    // A rejection shows the backend's message and keeps the data too.
    await name.fill("Control");
    await press(direct);
    await press(create, "Enter");
    await expect(banner).toContainText(
      "Una prestación con reserva directa admite una sola duración",
    );
    await expect(name).toHaveValue("Control");
    await expect(direct).toBeChecked();
    await review(page, "add-error");

    await press(minutes(90));
    await expect(page.getByLabel(/^Especialidad/)).toHaveValue("3");
    await press(create, "Enter");
    await expect(page).toHaveURL(/\/treatments\/edit\/1\?created=true$/);
    await expect(page.getByText("Prestación creada.")).toBeVisible();

    // Unsaved edits survive enabling a dentist.
    await name.fill("Control mensual");
    const enable = page.getByRole("button", {
      name: "Habilitar a María González",
    });
    const disable = page.getByRole("button", {
      name: "Deshabilitar a María González",
    });
    await press(enable, "Enter");
    await expect(page.getByText("Odontólogo habilitado.")).toBeVisible();
    await expect(disable).toBeFocused();
    await expect(name).toHaveValue("Control mensual");
    await press(disable, "Enter");
    await expect(page.getByText("Odontólogo deshabilitado.")).toBeVisible();
    await expect(enable).toBeFocused();
    await press(enable, "Enter");
    await expect(disable).toBeVisible();

    await press(page.getByRole("button", { name: "Guardar cambios" }), "Enter");
    await expect(page.getByText("Cambios guardados.")).toBeVisible();
    await expect(name).toHaveValue("Control mensual");
    await review(page, "edit");

    const active = page.getByRole("checkbox", { name: "Prestación activa" });
    await press(active);
    await press(page.getByRole("button", { name: "Guardar cambios" }), "Enter");
    await expect(page.getByText("Cambios guardados.")).toBeVisible();
    await expect(active).not.toBeChecked();

    await page.getByRole("link", { name: "Volver a las prestaciones" }).click();
    const row = page.getByRole("row", { name: /Control mensual/ });
    await expect(row).toContainText("Desactivada");
    await expect(row).toContainText("María González");
    await expect(row).toContainText("60 min");
  });

  test("un catálogo cargado se lee en los tres anchos", async ({
    page,
    request,
  }) => {
    await request.post(`${BACKEND}/api/__test/reset-catalogue?seed=1`);
    await signIn(page);
    await page.goto("/treatments");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText([
      "Cirugía Oral",
      "Ortodoncia",
      "Periodoncia",
    ]);
    await expect(
      page.getByText("Sin odontólogos habilitados: nadie puede reservarla"),
    ).toBeVisible();
    await review(page, "list");

    // Nobody holds the specialty of this one.
    await page
      .getByRole("link", {
        name: "Editar Tratamiento periodontal de Periodoncia",
      })
      .click();
    await expect(
      page.getByText(/Ningún odontólogo tiene la especialidad Periodoncia/),
    ).toBeVisible();
    await review(page, "edit-no-holder");
  });
});
