import { test, expect } from "@playwright/test";

/** @param {import('@playwright/test').Page} page @param {string} email */
async function signIn(
  page,
  email = "frontdesk@dentalclinic.com",
  password = "Admin123!",
) {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click('.auth-form button[type="submit"]');
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
}

/**
 * Saves a screenshot only when a directory is asked for.
 *
 * @param {import('@playwright/test').Page} page
 * @param {string} name
 */
async function shot(page, name) {
  const directory = process.env.RECEPTION_SHOTS_DIR;
  if (directory) {
    await page.screenshot({
      path: `${directory}/${name}.png`,
      animations: "disabled",
      fullPage: true,
    });
  }
}

/**
 * No horizontal overflow and 44px targets at each width, then back to desktop.
 *
 * @param {import('@playwright/test').Page} page
 * @param {string} name
 */
async function checkLayout(page, name) {
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      ),
      `${name} overflows at ${width}`,
    ).toBe(false);
    const small = await page
      .locator("main :is(a, button, input):visible")
      .evaluateAll((elements) =>
        elements
          .filter((element) => element.getBoundingClientRect().height < 43.5)
          .map((element) => element.outerHTML.slice(0, 120)),
      );
    expect(small, `${name} small targets at ${width}`).toEqual([]);
    await shot(page, `${name}-${width}`);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

const PAGES = [
  "/reception/patients",
  "/reception/patients/identify",
  "/reception/patients/add",
];

test.describe("Recepción: pacientes", () => {
  test("busca, distingue cada resultado y confirma la identidad", async ({
    page,
  }) => {
    await signIn(page);
    await page.getByRole("link", { name: "Buscar un paciente" }).click();
    await expect(page).toHaveURL(/\/reception\/patients$/);
    await checkLayout(page, "search");

    const byName = async (
      /** @type {string} */ first,
      /** @type {string} */ last,
    ) => {
      await page.getByLabel("Nombre", { exact: true }).fill(first);
      await page.getByLabel("Apellido").fill(last);
      await page.getByRole("button", { name: "Buscar por nombre" }).click();
    };

    await byName("J", "Pe");
    await expect(page.getByRole("alert")).toContainText("Revisá la búsqueda");
    await expect(page.getByRole("alert")).toBeFocused();
    await expect(page.getByLabel("Apellido")).toHaveValue("Pe");

    await byName("Ju", "Pe");
    const results = page.getByRole("heading", { name: "Resultados" });
    await expect(results).toBeFocused();
    await expect(
      page.getByRole("listitem").filter({ hasText: "DNI" }),
    ).toHaveText([
      /Juan Pérez.*\*{4}5678/s,
      /Julia Peralta.*Falta el teléfono/s,
    ]);
    expect(page.url()).not.toMatch(/Ju|Pe/);
    await checkLayout(page, "results");

    await byName("Marta", "Gómez");
    await expect(page.getByText(/más de 10/)).toBeVisible();

    await page.getByLabel("DNI").fill("50.000.000");
    await page.getByRole("button", { name: "Buscar por DNI" }).click();
    await expect(page.getByRole("alert")).toContainText("No se pudo buscar");
    await expect(page.getByRole("alert")).toBeFocused();
    await expect(page.getByText("Marta")).toHaveCount(0);

    await page.getByLabel("DNI").fill("42900000");
    await page.getByRole("button", { name: "Buscar por DNI" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "Esperá 30 minutos antes de volver a intentar",
    );
    await expect(page.getByRole("alert")).toBeFocused();
    await expect(page.getByLabel("DNI")).toHaveValue("42900000");
    await checkLayout(page, "throttled");

    await page.getByLabel("DNI").fill("99999999");
    await page.getByRole("button", { name: "Buscar por DNI" }).click();
    await expect(
      page.getByRole("heading", { name: "No encontramos pacientes" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Registrar paciente" }),
    ).toBeVisible();
    // The other search starts over, without stale text or error marks.
    for (const name of ["#firstName", "#lastName"]) {
      await expect(page.locator(name)).toHaveValue("");
      expect(
        await page
          .locator(name)
          .evaluate((input) => input.matches(":user-invalid")),
      ).toBe(false);
    }
    await checkLayout(page, "no-results");

    await page.getByLabel("DNI").fill("12345678");
    await page.getByRole("button", { name: "Buscar por DNI" }).click();
    await page.getByRole("link", { name: /Confirmar identidad/ }).click();
    await expect(page).toHaveURL(/\/reception\/patients\/identify$/);
    await expect(page.getByText("Juan Pérez")).toHaveCount(0);
    for (const input of await page.locator("main input").all()) {
      await expect(input).toHaveValue("");
    }
    await checkLayout(page, "identify");

    await page.getByLabel(/^Nombre/).fill("Juan");
    await page.getByLabel(/Apellido/).fill("Pérez");
    await page.getByLabel(/DNI/).fill("12345678");
    await page.getByLabel(/Email/).fill("otro@example.com");
    await page.getByRole("button", { name: "Confirmar identidad" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "No pudimos confirmar la identidad con esos datos",
    );
    await expect(page.getByRole("alert")).toBeFocused();
    await expect(page.getByLabel(/Email/)).toHaveValue("otro@example.com");
    await checkLayout(page, "mismatch");

    await page.getByLabel(/Email/).fill("juan@example.com");
    await page.getByRole("button", { name: "Confirmar identidad" }).click();
    await expect(
      page.getByRole("heading", { name: "Identidad confirmada" }),
    ).toBeFocused();
    await expect(page.getByText("11 5555-0001")).toBeVisible();
    expect(page.url()).not.toContain("juan");
    const stored = await page.evaluate(() =>
      JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
    );
    expect(stored).not.toContain("juan@example.com");
    await checkLayout(page, "identified");

    const upcoming = page.getByRole("link", { name: "Ver próximos turnos" });
    let loads = 0;
    page.on("request", (request) => {
      if (/\/reception\/patients\/1\b/.test(request.url())) loads += 1;
    });
    await upcoming.hover();
    await page.waitForTimeout(500);
    expect(loads, "loaded before the click").toBe(0);
    await upcoming.click();
    await expect(page).toHaveURL(/\/reception\/patients\/1$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Juan Pérez",
    );
    await expect(
      page.locator("main").getByRole("listitem").first(),
    ).toContainText("10:00–10:45");
    await checkLayout(page, "upcoming");
    await page.goBack();
    await page.getByLabel(/^Nombre/).fill("Juan");
    await page.getByLabel(/Apellido/).fill("Pérez");
    await page.getByLabel(/DNI/).fill("12345678");
    await page.getByLabel(/Email/).fill("juan@example.com");
    await page.getByRole("button", { name: "Confirmar identidad" }).click();

    await page
      .getByRole("button", { name: "Confirmar a otra persona" })
      .click();
    await expect(page.getByText("11 5555-0001")).toHaveCount(0);
    await expect(page.getByLabel(/Email/)).toHaveValue("");
  });

  test("recorre la agenda y no muestra turnos sin confirmar la identidad", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/reception");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Agenda de hoy",
    );
    const days = page.getByRole("navigation", { name: "Cambiar de día" });
    await expect(days.getByRole("link")).toHaveCount(1);
    await days.getByRole("link").click();
    await expect(page).toHaveURL(/\/reception\?date=\d{4}-\d{2}-\d{2}$/);
    const rows = page.locator("main").getByRole("listitem");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toContainText("10:15–11:00");
    await expect(rows.nth(1)).toContainText("En curso");
    await expect(rows.nth(2)).toContainText("Sin prestación registrada");
    await checkLayout(page, "agenda");

    await page.getByLabel("Otro día").fill("2099-01-03");
    await page.getByRole("button", { name: "Ver" }).click();
    await expect(
      page.getByRole("heading", { name: "La clínica no atiende este día" }),
    ).toBeVisible();
    await checkLayout(page, "agenda-weekend");
    await days.getByRole("link", { name: "Hoy" }).click();
    await expect(page).toHaveURL(/\/reception$/);
    await expect(page.getByLabel("Otro día")).not.toHaveValue("2099-01-03");

    await page.goto("/reception/patients/2");
    await expect(
      page.getByRole("heading", { name: "Falta confirmar la identidad" }),
    ).toBeVisible();
    await expect(page.getByText("Peralta")).toHaveCount(0);
    await checkLayout(page, "unidentified");
  });

  test("registra un paciente y ve la clave temporal una sola vez", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/reception/patients/add");
    await checkLayout(page, "add");

    const fill = async (/** @type {string} */ dni) => {
      await page.getByLabel(/DNI/).fill(dni);
      await page.getByLabel(/^Nombre/).fill("Nora");
      await page.getByLabel(/Apellido/).fill("Ríos");
      await page.getByLabel(/Email/).fill("nora@example.com");
      await page.getByLabel(/Teléfono/).fill("11 4444-2222");
      await page.getByRole("button", { name: "Registrar paciente" }).click();
    };

    await fill("12345678");
    await expect(page.getByRole("alert")).toContainText(
      "Derivá a administración",
    );
    await expect(page.getByRole("alert")).toBeFocused();
    await expect(page.getByLabel(/Teléfono/)).toHaveValue("11 4444-2222");

    await fill("50000000");
    await expect(page.getByRole("alert")).toContainText(
      "No pudimos confirmar si el paciente quedó registrado",
    );
    await expect(
      page.getByRole("link", { name: "Buscar el DNI" }),
    ).toBeVisible();

    await fill("40111222");
    const password = page.getByText("TempPass!54321");
    await expect(password).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Paciente registrado" }),
    ).toBeFocused();
    expect(page.url()).not.toContain("TempPass");
    await checkLayout(page, "password");

    const search = page.getByRole("link", { name: "Ir a la búsqueda" });
    await search.click();
    await expect(page.locator(".admin-leave-warning")).toBeVisible();
    await search.click();
    await expect(page).toHaveURL(/\/reception\/patients$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/reception\/patients\/add$/);
    await expect(password).toHaveCount(0);
  });

  test("avisa antes de salir con un alta en curso y no pierde la clave", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/reception/patients/add");
    await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
    /** @type {() => void} */
    let release = () => {};
    const held = new Promise((resolve) => (release = () => resolve(null)));
    await page.route("**/reception/patients/add*", async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue();
    });

    await page.getByLabel(/DNI/).fill("40111222");
    await page.getByLabel(/^Nombre/).fill("Nora");
    await page.getByLabel(/Apellido/).fill("Ríos");
    await page.getByLabel(/Email/).fill("nora@example.com");
    await page.getByLabel(/Teléfono/).fill("11 4444-2222");
    await page.getByRole("button", { name: "Registrar paciente" }).click();
    await expect(
      page.getByRole("button", { name: "Guardando..." }),
    ).toBeVisible();
    await expect(page.getByLabel(/DNI/)).toHaveValue("40111222");
    await page.getByRole("link", { name: "Cancelar" }).click();

    await expect(page.locator(".desk-leave-warning")).toBeInViewport();
    await expect(page).toHaveURL(/\/reception\/patients\/add$/);
    await checkLayout(page, "leaving");

    release();
    await expect(page.getByText("TempPass!54321")).toBeVisible();
  });

  for (const [path, button, fields] of /** @type {const} */ ([
    ["/reception/patients", "Buscar por DNI", { DNI: "12345678" }],
    [
      "/reception/patients/identify",
      "Confirmar identidad",
      {
        Nombre: "Juan",
        Apellido: "Pérez",
        "DNI completo": "12345678",
        "Email registrado": "juan@example.com",
      },
    ],
  ])) {
    test(`conserva lo escrito si se pierde la respuesta en ${path}`, async ({
      page,
    }) => {
      await signIn(page);
      // A full page load: the inputs come rendered from the server.
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute(
        "data-hydrated",
        "true",
      );
      await page.route(`**${path}*`, async (route) => {
        if (route.request().method() === "POST") await route.abort();
        else await route.continue();
      });
      for (const [label, value] of Object.entries(fields)) {
        await page.getByLabel(label, { exact: true }).fill(value);
      }
      await page.getByRole("button", { name: button }).click();
      await expect(page.getByRole("alert")).toContainText("No pudimos");
      for (const [label, value] of Object.entries(fields)) {
        await expect(page.getByLabel(label, { exact: true })).toHaveValue(
          value,
        );
      }
    });
  }

  test("solo recepción y administración abren estas pantallas", async ({
    page,
  }) => {
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
    }
    for (const [email, password] of [
      ["dentist@dentalclinic.com", "Dentist123!"],
      ["patient@dentalclinic.com", "Patient123!"],
    ]) {
      await page.context().clearCookies();
      await signIn(page, email, password);
      for (const path of PAGES) {
        expect((await page.goto(path))?.status(), `${email} ${path}`).toBe(403);
      }
    }

    await page.context().clearCookies();
    await signIn(page);
    expect((await page.goto("/patients"))?.status()).toBe(403);
    for (const path of PAGES) {
      expect((await page.goto(path))?.status(), path).toBe(200);
    }

    await page.context().clearCookies();
    await signIn(page, "admin@dentalclinic.com");
    for (const width of [1280, 1100, 992]) {
      await page.setViewportSize({ width, height: 800 });
      // Reached from the user menu, so the bar keeps its six links.
      await page.goto("/dashboard");
      await expect(page.locator("html")).toHaveAttribute(
        "data-hydrated",
        "true",
      );
      await page.locator(".user-dropdown > button").click();
      await page.getByRole("link", { name: "Atención en recepción" }).click();
      await expect(page).toHaveURL(/\/reception\/patients$/);
    }
    for (const path of PAGES) {
      expect((await page.goto(path))?.status(), path).toBe(200);
    }
  });
});
