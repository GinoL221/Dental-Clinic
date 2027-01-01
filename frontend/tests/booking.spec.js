import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./own-stack.js";

const WIDTHS = [1280, 390, 320];

/** @type {Record<"patient" | "dentist" | "admin", [string, string, RegExp]>} */
const ACCOUNTS = {
  patient: ["patient@dentalclinic.com", "Patient123!", /\/$/],
  dentist: ["dentist@dentalclinic.com", "Dentist123!", /\/$/],
  admin: ["admin@dentalclinic.com", "Admin123!", /\/dashboard$/],
};

/**
 * @param {import('@playwright/test').Page} page
 * @param {keyof typeof ACCOUNTS} role
 */
async function signIn(page, role) {
  const [email, password, landing] = ACCOUNTS[role];
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click('.auth-form button[type="submit"]');
  await expect(page).toHaveURL(landing);
}

/** @param {import('@playwright/test').Page} page @param {string} path */
async function open(page, path) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

/** A weekday some weeks ahead. @param {number} weeks */
function futureWeekday(weeks) {
  const day = new Date();
  day.setUTCDate(day.getUTCDate() + weeks * 7);
  while ([0, 6].includes(day.getUTCDay())) {
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return day.toISOString().slice(0, 10);
}

/**
 * @param {string} backendUrl
 * @param {string} query
 */
async function setBooking(backendUrl, query) {
  const res = await fetch(`${backendUrl}/api/__test/booking?${query}`, {
    method: "POST",
  });
  expect(res.ok).toBe(true);
}

/** @param {string} backendUrl */
async function lastUpdate(backendUrl) {
  const res = await fetch(`${backendUrl}/api/__test/last-requests`);
  return (await res.json()).lastAppointmentUpdate;
}

/**
 * At each width: no horizontal scroll, controls at least 44px tall, no axe
 * violation, and a screenshot when a directory is asked for.
 *
 * @param {import('@playwright/test').Page} page
 * @param {string} name
 */
async function review(page, name) {
  // Contrast is checked on the settled colours, not halfway through a fade.
  await page.emulateMedia({ reducedMotion: "reduce" });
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
        "main .btn, main select, main .admin-choice, main .patient-choice, main .auth-slot-chip",
      )
      .evaluateAll((elements) =>
        elements
          .filter((el) => {
            const { height } = el.getBoundingClientRect();
            return height > 0 && height < 43.5;
          })
          .map((el) => el.textContent?.trim() || el.id),
      );
    expect(short, `${name} small targets at ${width}px`).toEqual([]);
    expect(
      (await new AxeBuilder({ page }).analyze()).violations,
      `${name} at ${width}px`,
    ).toEqual([]);
    if (process.env.BOOKING_SHOTS_DIR) {
      await page.screenshot({
        path: `${process.env.BOOKING_SHOTS_DIR}/${name}-${width}.png`,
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

test.describe("Reserva por prestación (Mock E2E)", () => {
  test("el paciente reserva: prestación, profesional, día y horario", async ({
    page,
  }) => {
    await signIn(page, "patient");
    await open(page, "/appointments/add");
    await expect(page.getByRole("radio", { name: /^Extracción/ })).toHaveCount(
      0,
    );
    await review(page, "patient-add-empty-form");

    await press(page.getByRole("radio", { name: /^Limpieza/ }));
    await expect(page.getByRole("radio", { name: /González/ })).toHaveCount(0);
    await press(page.getByRole("radio", { name: /Pérez/ }));
    await press(page.locator('input[name="dayChoice"]').nth(3));
    const slot = page.getByRole("radio", { name: "10:00–10:45" });
    await press(slot);
    await review(page, "patient-add-chosen");

    await press(page.getByRole("button", { name: "Confirmar turno" }), "Enter");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Tu turno está confirmado",
    );
    await expect(page.locator("main")).toContainText("Limpieza · 10:00–10:45");
    await review(page, "patient-confirmed");
  });

  test("el odontólogo elige una de varias duraciones", async ({ page }) => {
    await signIn(page, "dentist");
    await open(page, "/appointments/add");
    await page.getByLabel(/^Seleccionar Paciente/).selectOption("1");
    await page.getByLabel(/^Prestación/).selectOption("203");
    await page.getByLabel(/^Fecha/).fill(futureWeekday(3));
    await expect(page.locator(".auth-slot-chip")).toHaveCount(0);

    await press(page.getByRole("radio", { name: "90 min" }));
    await press(page.getByRole("button", { name: "09:00–10:30" }), "Enter");
    await expect(page.getByLabel(/^Hora(\s|$)/)).toHaveValue("09:00");
    await expect(page.getByRole("button", { name: "16:45–18:15" })).toHaveCount(
      0,
    );
    await review(page, "dentist-add-durations");

    await press(page.getByRole("button", { name: "Programar Turno" }), "Enter");
    await expect(page).toHaveURL(/\/appointments$/);
  });

  test("administración mueve un turno y conserva la prestación", async ({
    page,
    stack,
  }) => {
    await signIn(page, "admin");
    await open(page, "/appointments/add");
    await page.getByLabel(/^Seleccionar Paciente/).selectOption("1");
    await page.getByLabel(/^Prestación/).selectOption("201");
    await page.getByLabel(/^Odontólogo/).selectOption("2");
    await page.getByLabel(/^Fecha/).fill(futureWeekday(2));
    await page.getByRole("button", { name: "10:00–10:30" }).click();
    await review(page, "admin-add");
    await page.getByRole("button", { name: "Programar Turno" }).click();
    await expect(page).toHaveURL(/\/appointments$/);

    await open(page, "/appointments/edit/100");
    await expect(page.getByLabel(/^Prestación/)).toHaveValue("");
    const date = futureWeekday(4);
    await page.getByLabel(/^Fecha/).fill(date);
    await page.getByRole("button", { name: "11:15–11:45" }).click();
    await review(page, "admin-edit-move");
    await page.getByRole("button", { name: "Actualizar Turno" }).click();
    await expect(page).toHaveURL(/\/appointments$/);

    const sent = await lastUpdate(stack.backendUrl);
    expect(sent).toMatchObject({ date, time: "11:15", dentistId: 2 });
    expect(sent).not.toHaveProperty("treatmentId");
    expect(sent).not.toHaveProperty("durationMinutes");
  });

  test("un turno anterior pide prestación solo al moverlo", async ({
    page,
    stack,
  }) => {
    await signIn(page, "admin");
    await open(page, "/appointments/edit/1");
    await expect(page.locator("main")).toContainText(
      "Sin prestación registrada (30 min)",
    );
    await expect(page.locator(".auth-slot-chip")).toHaveCount(0);
    await review(page, "admin-edit-without-treatment");
    await page.getByLabel(/^Descripción/).fill("Solo el motivo");
    await page.getByRole("button", { name: "Actualizar Turno" }).click();
    await expect(page).toHaveURL(/\/appointments$/);
    expect(await lastUpdate(stack.backendUrl)).not.toHaveProperty(
      "treatmentId",
    );

    await open(page, "/appointments/edit/1");
    const date = futureWeekday(3);
    await page.getByLabel(/^Fecha/).fill(date);
    await page.getByRole("button", { name: "Actualizar Turno" }).click();
    await expect(page.locator(".auth-card > [role=alert]")).toContainText(
      "Elegí una prestación para modificar el turno.",
    );
    await expect(page.locator(".auth-card > [role=alert]")).toBeFocused();
    await expect(page.getByLabel(/^Fecha/)).toHaveValue(date);

    await page.getByLabel(/^Prestación/).selectOption("201");
    await page.getByRole("button", { name: "09:15–09:45" }).click();
    await page.getByRole("button", { name: "Actualizar Turno" }).click();
    await expect(page).toHaveURL(/\/appointments$/);
    expect(await lastUpdate(stack.backendUrl)).toMatchObject({
      treatmentId: 201,
      durationMinutes: 30,
      time: "09:15",
    });
  });

  test("sin prestaciones se explica qué falta según el rol", async ({
    page,
    stack,
  }) => {
    await setBooking(stack.backendUrl, "empty=1");
    await signIn(page, "admin");
    await open(page, "/appointments/add");
    await expect(page.locator("main form")).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Ir a Prestaciones" }),
    ).toHaveAttribute("href", "/treatments");
    await review(page, "admin-empty-catalogue");

    await page.context().clearCookies();
    await signIn(page, "patient");
    await open(page, "/appointments/add");
    await expect(page.locator("main form")).toHaveCount(0);
    await expect(page.locator("main")).toContainText(
      "Comunicate con la clínica",
    );
    await review(page, "patient-empty-catalogue");
  });

  test("un conflicto al guardar actualiza los horarios sin perder lo elegido", async ({
    page,
    stack,
  }) => {
    await signIn(page, "patient");
    await open(page, "/appointments/add");
    await page.getByRole("radio", { name: /^Control/ }).check();
    await page.getByRole("radio", { name: /González/ }).check();
    await page.locator('input[name="dayChoice"]').nth(3).check();
    await page.getByRole("radio", { name: "10:00–10:30" }).check();
    await page.getByLabel(/^Motivo/).fill("Dolor");

    await setBooking(stack.backendUrl, "reject=1");
    const refreshed = page.waitForResponse(/api\/appointments\/availability/);
    await page.getByRole("button", { name: "Confirmar turno" }).click();
    await refreshed;

    const alert = page.locator("#form-alert");
    await expect(alert).toContainText(
      "El odontólogo ya tiene un turno en esa fecha y hora",
    );
    await expect(alert).toBeFocused();
    await expect(page.getByRole("radio", { name: /^Control/ })).toBeChecked();
    await expect(page.getByRole("radio", { name: /González/ })).toBeChecked();
    await expect(page.locator('input[name="dayChoice"]').nth(3)).toBeChecked();
    await expect(page.getByLabel(/^Motivo/)).toHaveValue("Dolor");
    await review(page, "patient-conflict");
  });

  test("un conflicto tardío conserva el nuevo horario si sigue libre", async ({
    page,
    stack,
  }) => {
    await signIn(page, "patient");
    await open(page, "/appointments/add");
    await page.getByRole("radio", { name: /^Control/ }).check();
    await page.getByRole("radio", { name: /González/ }).check();
    await page.locator('input[name="dayChoice"]').nth(3).check();
    const original = page.getByRole("radio", { name: "10:00–10:30" });
    const replacement = page.getByRole("radio", { name: "12:00–12:30" });
    await original.check();
    await setBooking(stack.backendUrl, "reject=1");

    /** @type {() => void} */
    let release = () => {};
    const held = new Promise((resolve) => (release = () => resolve(null)));
    await page.route("**/appointments/add", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await held;
      await route.continue();
    });
    const sent = page.waitForRequest((r) => r.method() === "POST");
    await page.getByRole("button", { name: "Confirmar turno" }).click();
    await sent;
    try {
      await replacement.check();
    } finally {
      release();
    }
    await expect(page.locator("#form-alert")).toBeFocused();
    await expect(replacement).toBeChecked();
    await expect(original).not.toBeChecked();
  });

  test("salir mientras se guarda ignora la respuesta", async ({ page }) => {
    await signIn(page, "admin");
    await open(page, "/appointments/add");
    await page.getByLabel(/^Seleccionar Paciente/).selectOption("1");
    await page.getByLabel(/^Prestación/).selectOption("201");
    await page.getByLabel(/^Odontólogo/).selectOption("2");
    await page.getByLabel(/^Fecha/).fill(futureWeekday(2));
    await page.getByRole("button", { name: "12:00–12:30" }).click();

    /** @type {() => void} */
    let release = () => {};
    const held = new Promise((resolve) => (release = () => resolve(null)));
    await page.route("**/appointments/add", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const response = await route.fetch({ maxRedirects: 0 });
      await held;
      await route.fulfill({ response });
    });
    const sent = page.waitForRequest((r) => r.method() === "POST");
    const answered = page.waitForResponse(
      (r) => r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Programar Turno" }).click();
    await sent;

    await page
      .getByRole("navigation")
      .getByRole("link", { name: "Pacientes", exact: true })
      .click();
    await expect(page).toHaveURL(/\/patients$/);
    release();
    await answered;
    await page.waitForLoadState("networkidle");
    // The redirect of the stale answer must not move the user.
    await expect(page).toHaveURL(/\/patients$/);
  });

  test("un conflicto al mover un turno conserva lo elegido y actualiza los horarios", async ({
    page,
    stack,
  }) => {
    await signIn(page, "admin");
    await open(page, "/appointments/edit/11");
    // The mock's patient list does not include this appointment's patient.
    await page.getByLabel(/^Seleccionar Paciente/).selectOption("1");
    const date = futureWeekday(3);
    await page.getByLabel(/^Fecha/).fill(date);
    await page.getByRole("button", { name: "11:15–11:45" }).click();
    await page.getByLabel(/^Descripción/).fill("Dolor");

    await setBooking(stack.backendUrl, "reject=1");
    const refreshed = page.waitForResponse(/api\/appointments\/availability/);
    await page.getByRole("button", { name: "Actualizar Turno" }).click();
    await refreshed;

    const alert = page.locator(".auth-card > [role=alert]");
    await expect(alert).toContainText(
      "El odontólogo ya tiene un turno en esa fecha y hora",
    );
    await expect(alert).toBeFocused();
    await expect(page.getByLabel(/^Fecha/)).toHaveValue(date);
    await expect(page.getByLabel(/^Hora(\s|$)/)).toHaveValue("11:15");
    await expect(page.getByLabel(/^Descripción/)).toHaveValue("Dolor");
    await expect(
      page.getByRole("button", { name: "11:15–11:45" }),
    ).toHaveAttribute("aria-pressed", "true");
    await review(page, "admin-edit-conflict");
  });
});

test.describe("Prestación y horario en las listas (Mock E2E)", () => {
  const BOTH = [
    "Limpieza",
    "10:00–10:45",
    "Sin prestación registrada",
    "11:00–11:30",
  ];

  /** @param {import('@playwright/test').Page} page */
  async function expectBoth(page) {
    for (const text of BOTH) {
      await expect(page.locator("main")).toContainText(text);
    }
  }

  /**
   * @param {import('@playwright/test').Page} page
   * @param {string} name
   */
  async function reviewDialog(page, name) {
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("10:00–10:45");
    await expect(dialog).toContainText("Limpieza");
    await review(page, name);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }

  test.beforeEach(async ({ stack }) => {
    await setBooking(stack.backendUrl, "mixed=1");
  });

  test("las del paciente", async ({ page }) => {
    await signIn(page, "patient");
    await expect(page.locator("main")).toContainText("10:00–10:45");
    await expect(page.locator("main")).toContainText("Limpieza");
    await expect(page.locator("main")).toContainText("11:00–11:30");
    await review(page, "lists-patient-home");

    await open(page, "/appointments");
    await expectBoth(page);
    await review(page, "lists-patient-appointments");
    await page
      .getByRole("button", { name: /^Cancelar turno .*a las 10:00/ })
      .first()
      .click();
    await reviewDialog(page, "lists-patient-cancel");
  });

  test("las del odontólogo", async ({ page }) => {
    await signIn(page, "dentist");
    await expectBoth(page);
    await review(page, "lists-dentist-home");

    await open(page, "/appointments");
    await expectBoth(page);
    await review(page, "lists-dentist-agenda");
    await page
      .getByRole("button", { name: /^Cancelar turno .*10:00/ })
      .first()
      .click();
    await reviewDialog(page, "lists-dentist-cancel");
  });

  test("las de administración", async ({ page }) => {
    await signIn(page, "admin");
    await expectBoth(page);
    await review(page, "lists-admin-dashboard");

    await open(page, "/appointments");
    await expectBoth(page);
    await review(page, "lists-admin-appointments");
    await page
      .getByRole("button", { name: /^Eliminar turno/ })
      .first()
      .click();
    await expect(page.getByRole("dialog")).toContainText("10:00–10:45");
    await review(page, "lists-admin-delete");
  });
});
