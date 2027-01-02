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

/** @param {import('@playwright/test').Page} page */
async function openBooking(page) {
  await signIn(page);
  await page.goto("/reception/patients/identify");
  await page.getByLabel(/^Nombre/).fill("Marta");
  await page.getByLabel(/Apellido/).fill("Gómez 1");
  await page.getByLabel(/DNI/).fill("30000000");
  await page.getByLabel(/Email/).fill("marta0@example.com");
  await page.getByRole("button", { name: "Confirmar identidad" }).click();
  await expect(
    page.getByRole("link", { name: "Ver próximos turnos" }),
  ).toBeVisible();
  await page.goto("/reception/patients/100/book?treatmentId=1&from=2099-01-05");
  await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {RegExp} time
 */
function firstAt(page, time) {
  return page.getByRole("group", { name: time }).getByRole("radio").first();
}

/**
 * Holds the booking request until it is released.
 *
 * @param {import('@playwright/test').Page} page
 * @param {(route: import('@playwright/test').Route) => Promise<void>} finish
 */
async function holdBooking(page, finish) {
  const gate = Promise.withResolvers();
  const arrived = Promise.withResolvers();
  await page.route("**/book**", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    arrived.resolve(undefined);
    await gate.promise;
    await finish(route);
  });
  return { arrived: arrived.promise, release: () => gate.resolve(undefined) };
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
          .filter((element) => {
            // A radio or checkbox is pressed through its label.
            const target = element.closest("label") ?? element;
            return target.getBoundingClientRect().height < 43.5;
          })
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

  test("confirma el aviso de última hora sin JavaScript", async ({
    page,
    browser,
  }) => {
    await signIn(page);
    await page.goto("/reception/patients/identify");
    await page.getByLabel(/^Nombre/).fill("Marta");
    await page.getByLabel(/Apellido/).fill("Gómez 1");
    await page.getByLabel(/DNI/).fill("30000000");
    await page.getByLabel(/Email/).fill("marta0@example.com");
    await page.getByRole("button", { name: "Confirmar identidad" }).click();
    await expect(
      page.getByRole("link", { name: "Ver próximos turnos" }),
    ).toBeVisible();
    const native = await browser.newPage({
      javaScriptEnabled: false,
      storageState: await page.context().storageState(),
    });
    try {
      await native.goto(
        new URL(
          "/reception/patients/100/book?treatmentId=2&from=2099-01-05",
          page.url(),
        ).href,
      );
      const time = native
        .getByRole("group", { name: /08:00/ })
        .getByRole("radio");
      const phone = native.getByLabel("Por teléfono");
      await time.check();
      await phone.check();
      const submit = native.getByRole("button", { name: "Reservar turno" });
      await submit.click();
      const notice = native.getByLabel("Ya se lo avisé al paciente");
      await expect(notice).toBeVisible();
      await expect(notice).toHaveAccessibleDescription(/marcá la casilla/);
      await expect(time).toBeChecked();
      await expect(phone).toBeChecked();
      await notice.check();
      await submit.click();
      await expect(native).toHaveURL(/\/reception\/patients\/100\?booked=\d+$/);
      await expect(native.getByRole("status")).toContainText(
        "Turno reservado:",
      );
    } finally {
      await native.close();
    }
  });

  test("conserva lo elegido sin JavaScript si falta un dato", async ({
    page,
    browser,
  }) => {
    await openBooking(page);
    const native = await browser.newPage({
      javaScriptEnabled: false,
      storageState: await page.context().storageState(),
    });
    try {
      const submit = native.getByRole("button", { name: "Reservar turno" });
      const phone = native.getByLabel("Por teléfono");

      await native.goto(page.url());
      await firstAt(native, /08:00/).check();
      await submit.click();
      await expect(native.locator(".field-error")).toHaveText([
        "Elegí cómo lo pidió.",
      ]);
      await expect(firstAt(native, /08:00/)).toBeChecked();

      await native.goto(page.url());
      await phone.check();
      await submit.click();
      await expect(native.locator(".field-error")).toHaveText([
        "Elegí un horario.",
      ]);
      await expect(phone).toBeChecked();
    } finally {
      await native.close();
    }
  });

  test("reserva un turno para el paciente identificado", async ({ page }) => {
    await signIn(page);
    await page.goto("/reception/patients/100/book");
    await expect(
      page.getByRole("heading", { name: "Falta confirmar la identidad" }),
    ).toBeVisible();

    await page.goto("/reception/patients/identify");
    await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
    await page.getByLabel(/^Nombre/).fill("Marta");
    await page.getByLabel(/Apellido/).fill("Gómez 1");
    await page.getByLabel(/DNI/).fill("30000000");
    await page.getByLabel(/Email/).fill("marta0@example.com");
    await page.getByRole("button", { name: "Confirmar identidad" }).click();
    await page.getByRole("link", { name: "Ver próximos turnos" }).click();
    await page.getByRole("link", { name: "Reservar turno" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Reservar turno",
    );
    await checkLayout(page, "book-search");

    await page.getByLabel("Prestación").selectOption({ index: 1 });
    await page.getByLabel("Franja").selectOption("AFTERNOON");
    await page.getByLabel("Desde el día").fill("2099-01-05");
    await page.getByRole("button", { name: "Buscar horarios" }).click();
    await expect(page.getByText("13:00–13:45")).toBeVisible();
    await expect(page.getByLabel("Franja")).toHaveValue("AFTERNOON");
    await page.getByLabel("Franja").selectOption("MORNING");
    await expect(
      page.getByRole("form", { name: "Confirmar el turno" }),
    ).toHaveCount(0);
    await page.getByLabel("Franja").selectOption("AFTERNOON");
    await page.getByRole("button", { name: "Buscar horarios" }).click();
    await page.getByRole("link", { name: "Ver más horarios" }).click();
    await expect(page.getByText("13:45–14:30")).toBeVisible();
    await expect(page.getByText("13:00–13:45")).toHaveCount(0);

    // Nothing chosen: every missing choice is marked and the first has focus.
    await page.getByRole("button", { name: "Reservar turno" }).click();
    await expect(page.locator(".field-error")).toHaveText([
      "Elegí un horario.",
      "Elegí cómo lo pidió.",
    ]);
    await expect(page.locator('input[name="slot"]').first()).toBeFocused();
    await checkLayout(page, "book-empty");

    // A time taken meanwhile: explained, and nothing is booked.
    await page.getByLabel("Franja").selectOption("");
    await page.getByRole("button", { name: "Buscar horarios" }).click();
    await page
      .getByRole("group", { name: /08:30/ })
      .getByLabel("Dr/a. Carlos Pérez")
      .check();
    await page.getByLabel("Por teléfono").check();
    await page.getByRole("button", { name: "Reservar turno" }).click();
    const firstTime = page.locator('input[name="slot"]').first();
    await expect(firstTime).toBeFocused();
    await expect(firstTime).toHaveAccessibleDescription(
      "No se reservó lunes 5 de enero, 08:30, con Dr/a. Carlos Pérez: El odontólogo ya tiene un turno en esa fecha y hora. Elegí otro horario.",
    );
    await expect(page.getByLabel("Por teléfono")).toBeChecked();
    await checkLayout(page, "book-taken");
    await page.getByRole("button", { name: "Reservar turno" }).click();
    await expect(firstTime).toBeFocused();
    await expect(page.locator(".field-error")).toHaveText([
      "No se reservó lunes 5 de enero, 08:30, con Dr/a. Carlos Pérez: El odontólogo ya tiene un turno en esa fecha y hora. Elegí otro horario.",
    ]);

    // Under an hour away: the notice must be confirmed first.
    await page.getByLabel("Prestación").selectOption("2");
    await page.getByRole("button", { name: "Buscar horarios" }).click();
    await expect(page.getByText("08:00–08:30")).toBeVisible();
    await page.getByRole("group", { name: /08:00/ }).getByRole("radio").check();
    await page.getByLabel("En el mostrador").check();
    const notice = page.getByLabel("Ya se lo avisé al paciente");
    await expect(notice).toBeVisible();
    await checkLayout(page, "book-notice");
    await page.getByRole("button", { name: "Reservar turno" }).click();
    await expect(notice).toBeFocused();
    await expect(notice).toHaveAccessibleDescription(/marcá la casilla/);
    await checkLayout(page, "book-unconfirmed");
    await notice.check();
    await expect(page.locator(".field-error")).toHaveCount(0);
    await page.getByRole("button", { name: "Reservar turno" }).click();

    await expect(page).toHaveURL(/\/reception\/patients\/100\?booked=\d+$/);
    await expect(page.getByRole("status")).toContainText(
      "Turno reservado: lunes 5 de enero, 08:00–08:30. Evaluación general, con Dr/a. María González.",
    );
    await expect(page.getByRole("status")).toBeFocused();
    await checkLayout(page, "booked");
  });

  for (const date of ["2099-01-06", "2099-01-07"]) {
    test(`conserva el rechazo si no hay alternativas tras actualizar ${date}`, async ({
      page,
    }) => {
      await signIn(page);
      await page.goto("/reception/patients/identify");
      await page.getByLabel(/^Nombre/).fill("Marta");
      await page.getByLabel(/Apellido/).fill("Gómez 1");
      await page.getByLabel(/DNI/).fill("30000000");
      await page.getByLabel(/Email/).fill("marta0@example.com");
      await page.getByRole("button", { name: "Confirmar identidad" }).click();
      await page.getByRole("link", { name: "Ver próximos turnos" }).click();
      await page.getByRole("link", { name: "Reservar turno" }).click();
      await page.getByLabel("Prestación").selectOption({ index: 1 });
      await page.getByLabel("Desde el día").fill(date);
      await page.getByRole("button", { name: "Buscar horarios" }).click();
      await page
        .getByRole("group", { name: /08:30/ })
        .getByRole("radio")
        .first()
        .check();
      await page.getByLabel("Por teléfono").check();
      await page.getByRole("button", { name: "Reservar turno" }).click();
      const rejection = page
        .getByRole("alert")
        .filter({ hasText: "No se reservó" });
      await expect(rejection).toBeVisible();
      await expect(rejection).toBeFocused();
      await expect(rejection).not.toContainText("Elegí otro horario");
      await expect(
        page.getByRole("form", { name: "Confirmar el turno" }),
      ).toHaveCount(0);
      const original = page.url();
      await page.getByRole("button", { name: "Buscar horarios" }).click();
      await expect(page.getByRole("group", { name: /08:30/ })).toBeVisible();
      await expect(page).toHaveURL(original);
      await expect(rejection).toHaveCount(0);
    });
  }

  test("avisa si se pierde la respuesta y no deja buscar mientras espera", async ({
    page,
  }) => {
    await openBooking(page);
    await firstAt(page, /08:00/).check();
    await page.getByLabel("Por teléfono").check();
    const held = await holdBooking(page, (route) => route.abort("failed"));
    const original = page.url();
    await page.getByRole("button", { name: "Reservar turno" }).click();
    await held.arrived;
    for (const name of ["Prestación", "Profesional", "Franja"]) {
      await expect(page.getByLabel(name, { exact: true })).toBeDisabled();
    }
    await expect(page.getByLabel("Desde el día")).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Buscar horarios" }),
    ).toBeDisabled();
    await page
      .getByRole("link", { name: "Ver más horarios" })
      .click({ force: true });
    await expect(page).toHaveURL(original);
    held.release();
    await expect(
      page.getByText("No sabemos si el turno se guardó"),
    ).toBeVisible();
    await expect(page.getByLabel("Franja")).toBeEnabled();
  });

  test("conserva lo elegido mientras espera un rechazo", async ({ page }) => {
    await openBooking(page);
    await firstAt(page, /08:30/).check();
    await page.getByLabel("Por teléfono").check();
    const held = await holdBooking(page, (route) => route.fallback());
    await page.getByRole("button", { name: "Reservar turno" }).click();
    await held.arrived;
    await page.getByLabel("En el mostrador").check();
    await firstAt(page, /08:00/).check();
    held.release();
    await expect(page.locator(".field-error")).toHaveText(
      /^No se reservó lunes 5 de enero, 08:30.*fecha y hora\.$/,
    );
    await expect(page.getByLabel("En el mostrador")).toBeChecked();
    await expect(firstAt(page, /08:00/)).toBeChecked();
  });

  test("muestra los horarios al reintentar una carga fallida", async ({
    page,
  }) => {
    await openBooking(page);
    let failures = 0;
    await page.route("**/__data.json**", async (route) => {
      failures += 1;
      if (failures > 1) return route.fallback();
      const response = await route.fetch();
      const [first, ...rest] = (await response.text()).split("\n");
      const answer = JSON.parse(first);
      answer.nodes.at(-1).data = [{ outcome: 1 }, "failed"];
      await route.fulfill({
        response,
        body: [JSON.stringify(answer), ...rest].join("\n"),
      });
    });
    await page.getByRole("button", { name: "Buscar horarios" }).click();
    await page.getByRole("button", { name: "Reintentar" }).click();
    await expect(firstAt(page, /08:00/)).toBeVisible();
  });

  test("conserva lo escrito en el alta antes de cargar JavaScript", async ({
    page,
  }) => {
    await signIn(page);
    const gate = Promise.withResolvers();
    await page.route("**/_app/**/*.js", async (route) => {
      await gate.promise;
      await route.continue();
    });
    await page.goto("/reception/patients/add", { waitUntil: "commit" });
    await page.getByLabel(/DNI/).fill("30111222");
    await page.getByLabel("Calle").fill("Corrientes");
    await expect(page.locator("html")).not.toHaveAttribute("data-hydrated");
    gate.resolve(undefined);
    await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
    await expect(page.getByLabel(/DNI/)).toHaveValue("30111222");
    await expect(page.getByLabel("Calle")).toHaveValue("Corrientes");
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
