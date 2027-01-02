import { test, expect } from "@playwright/test";

const BACKEND_URL = `http://127.0.0.1:${process.env.E2E_BACKEND_PORT || 8080}`;

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} email
 * @param {string} password
 */
async function loginAs(page, email, password, forceSubmit = false) {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click('.auth-form button[type="submit"]', { force: forceSubmit });
}

test.describe("Formularios con campos bloqueados por rol (Mock E2E)", () => {
  test.beforeEach(async ({ request }) => {
    await request.post(`${BACKEND_URL}/api/__test/reset`);
  });

  test("DENTIST en /dentists/edit/2 tiene matrícula y email bloqueados y envía valores únicos por hidden mirrors", async ({
    page,
    request,
  }) => {
    await loginAs(page, "dentist@dentalclinic.com", "Dentist123!");
    await expect(page).toHaveURL(/\/$/);

    await page.goto("/dentists/edit/2");

    const regInput = page.locator("#registrationNumber");
    const emailInput = page.locator("#email");
    await expect(regInput).toBeDisabled();
    await expect(emailInput).toBeDisabled();
    await expect(page.locator("#registrationNumber-role-note")).toContainText(
      "Solo lectura para el odontólogo",
    );
    await expect(page.locator("#email-role-note")).toContainText(
      "Solo lectura para el odontólogo",
    );

    await page.fill("#firstName", "María Editada");
    await page.click('form[action="?/update"] button[type="submit"]');

    await expect(page).toHaveURL(/\/dentists\/edit\/2\?saved=true$/);
    await expect(page.locator('.alert-success[role="status"]')).toContainText(
      "Tus datos se actualizaron correctamente.",
    );

    const inspectRes = await request.get(
      `${BACKEND_URL}/api/__test/last-requests`,
    );
    expect(inspectRes.ok()).toBe(true);
    const { lastDentistUpdate } = await inspectRes.json();
    expect(lastDentistUpdate).toEqual({
      firstName: "María Editada",
      lastName: "González",
      email: "dentist@dentalclinic.com",
      registrationNumber: "2002",
    });
  });

  test("una edición rechazada conserva los demás datos", async ({ page }) => {
    await loginAs(page, "admin@dentalclinic.com", "Admin123!");
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/patients/edit/1");
    await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
    await page.fill("#lastName", "Falla");
    await page.click('.auth-actions button[type="submit"]');
    await expect(page.locator("#lastName")).toHaveAccessibleDescription(
      "El apellido no es válido",
    );
    await expect(page.locator("#lastName")).toHaveValue("Falla");
    await expect(page.locator("#firstName")).toHaveValue("Juan");
    await expect(page.locator("#email")).toHaveValue("juan@example.com");
    await expect(page.locator("#phone")).toHaveValue("11 5555-0001");
    await expect(page.locator("#street_edit")).toHaveValue("Av. Corrientes");
  });

  for (const path of [
    "/patients/add",
    "/dentists/add",
    "/patients/edit/1",
    "/receptionists/add",
  ]) {
    test(`conserva lo escrito en ${path} antes de cargar JavaScript`, async ({
      page,
    }) => {
      await loginAs(page, "admin@dentalclinic.com", "Admin123!");
      await expect(page).toHaveURL(/\/dashboard$/);
      const gate = Promise.withResolvers();
      await page.route("**/_app/**/*.js", async (route) => {
        await gate.promise;
        await route.continue();
      });
      await page.goto(path, { waitUntil: "commit" });
      await page.fill("#firstName", "Nora");
      gate.resolve(undefined);
      await expect(page.locator("html")).toHaveAttribute(
        "data-hydrated",
        "true",
      );
      await expect(page.locator("#firstName")).toHaveValue("Nora");
    });
  }

  test("DENTIST en /appointments/add tiene odontólogo precargado y bloqueado", async ({
    page,
  }) => {
    await loginAs(page, "dentist@dentalclinic.com", "Dentist123!");
    await expect(page).toHaveURL(/\/$/);

    await page.goto("/appointments/add");

    const dentistSelect = page.locator("#dentistId");
    await expect(dentistSelect).toBeDisabled();
    await expect(dentistSelect).toHaveValue("2");
    await expect(page.locator("#dentistId-role-note")).toContainText(
      "Este turno quedará asignado a tu agenda.",
    );
  });

  test("DENTIST en /appointments/edit/1 tiene odontólogo bloqueado y envía dentistId único por hidden mirror", async ({
    page,
    request,
  }) => {
    await loginAs(page, "dentist@dentalclinic.com", "Dentist123!");
    await expect(page).toHaveURL(/\/$/);

    await page.goto("/appointments/edit/1");

    const dentistSelect = page.locator("#dentistId");
    await expect(dentistSelect).toBeDisabled();
    await expect(page.locator("#dentistId-role-note")).toContainText(
      "No podés reasignar el odontólogo del turno.",
    );

    await page.fill("#description", "Control actualizado");
    await page.click('.auth-form button[type="submit"]');

    await expect(page).toHaveURL(/\/appointments$/);

    const inspectRes = await request.get(
      `${BACKEND_URL}/api/__test/last-requests`,
    );
    expect(inspectRes.ok()).toBe(true);
    const { lastAppointmentUpdate } = await inspectRes.json();
    expect(lastAppointmentUpdate.dentistId).toBe(2);
    expect(lastAppointmentUpdate.description).toBe("Control actualizado");
  });
});

test.describe("appointments/edit/1 preserva oldData sin JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("Tras fallo del servidor en SSR, conserva patientId, dentistId, status y description", async ({
    page,
    request,
  }) => {
    await request.post(`${BACKEND_URL}/api/__test/reset`);

    await loginAs(page, "admin@dentalclinic.com", "Admin123!", true);
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto("/appointments/edit/1");

    await page.selectOption("#patientSelect", "2");
    await page.selectOption("#dentistId", "1");
    await page.selectOption("#statusSelect", "IN_PROGRESS");
    await page.fill("#description", "TRIGGER_ERROR");
    await page.click('.auth-form button[type="submit"]', { force: true });

    const alert = page.locator(".alert-danger");
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("Horario no disponible");

    await expect(page.locator("#patientSelect")).toHaveValue("2");
    await expect(page.locator("#dentistId")).toHaveValue("1");
    await expect(page.locator("#statusSelect")).toHaveValue("IN_PROGRESS");
    await expect(page.locator("#description")).toHaveValue("TRIGGER_ERROR");
  });
});

test.describe("Contraseña temporal única al crear paciente y odontólogo (Mock E2E)", () => {
  test.beforeEach(async ({ request }) => {
    await request.post(`${BACKEND_URL}/api/__test/reset`);
  });

  test("Al crear paciente con contraseña en blanco muestra #temporary-password-value y el botón copiar muestra feedback", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await loginAs(page, "admin@dentalclinic.com", "Admin123!");
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto("/patients/add");
    await page.locator('html[data-hydrated="true"]').waitFor();
    await page.fill("#cardIdentity", "40123456");
    await page.fill("#firstName", "Lucía");
    await page.fill("#lastName", "Fernández");
    await page.fill("#email", "lucia@example.com");
    await page.fill("#phone", "11 1234-5678");
    await page.click('.auth-form button[type="submit"]');

    await expect(page).toHaveURL(/\/patients\/add$/);
    const codeEl = page.locator("#temporary-password-value");
    await expect(codeEl).toBeVisible();
    await expect(codeEl).toHaveText("TempPass!12345");

    const copyBtn = page.locator("button.copy-button");
    await expect(copyBtn).toBeVisible();
    await copyBtn.click();

    const feedback = page.locator(".copy-feedback");
    await expect(feedback).toContainText("Copiada");
    await expect(copyBtn).toBeEnabled();
  });

  test("Al crear odontólogo con contraseña en blanco muestra #temporary-password-value", async ({
    page,
  }) => {
    await loginAs(page, "admin@dentalclinic.com", "Admin123!");
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto("/dentists/add");
    await page.locator('html[data-hydrated="true"]').waitFor();
    await page.fill("#registrationNumber", "99887");
    await page.fill("#firstName", "Roberto");
    await page.fill("#lastName", "Sosa");
    await page.fill("#email", "roberto@dentalclinic.com");
    await page.click('.auth-form button[type="submit"]');

    await expect(page).toHaveURL(/\/dentists\/add$/);
    const codeEl = page.locator("#temporary-password-value");
    await expect(codeEl).toBeVisible();
    await expect(codeEl).toHaveText("TempPass!12345");
  });
});

test.describe("Teléfono del paciente (Mock E2E)", () => {
  test.beforeEach(async ({ request }) => {
    await request.post(`${BACKEND_URL}/api/__test/reset`);
  });

  test("alta pública y de administración piden un teléfono tel obligatorio", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    for (const path of ["/users/register", "/patients/add"]) {
      if (path === "/patients/add") {
        await loginAs(page, "admin@dentalclinic.com", "Admin123!");
        await expect(page).toHaveURL(/\/dashboard$/);
      }
      await page.goto(path);
      const phone = page.getByLabel("Teléfono");
      await expect(phone).toHaveAttribute("type", "tel");
      await expect(phone).toHaveAttribute("autocomplete", "tel");
      await expect(phone).toHaveAttribute("required", "");
      const box = await phone.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    }
  });

  test("la edición exige el teléfono solo cuando ya hay uno cargado", async ({
    page,
  }) => {
    await loginAs(page, "admin@dentalclinic.com", "Admin123!");
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto("/patients/edit/1");
    await expect(page.locator("#phone")).toHaveValue("11 5555-0001");
    await expect(page.locator("#phone")).toHaveAttribute("required", "");

    await page.goto("/patients/edit/3");
    await expect(page.locator("#phone")).toHaveValue("");
    await expect(page.locator("#phone")).not.toHaveAttribute("required");
  });
});
