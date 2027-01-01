// Full-stack patient journey covering S1-S5, S6, and S8:
// guest day-only landing -> redirect preserving date/fromCover -> patient flat
// nav, poster home, dentist directory preselection, availability-backed booking
// (quarter-hour starts, no interval overlaps), confirmation, and self-cancellation freeing slot.
import {
  test,
  expect,
  bookingDate,
  nextUtcWeekday,
  toIsoDate,
  bookableTime,
  longListDates,
  backendUrl,
  readAuthToken,
  bookableTreatment,
  DIRECT_TREATMENT,
} from "./fixtures/e2e.js";
import { LoginPage } from "./pages/login.js";
import { PatientBookingPage } from "./pages/patient-booking.js";

const NON_ADMIN_EMAIL = process.env.E2E_NON_ADMIN_EMAIL || "";
const NON_ADMIN_PASSWORD = process.env.E2E_NON_ADMIN_PASSWORD || "";

const OLD_LANDING_CONTACT_COPY =
  "Para reprogramar o cancelar un turno que ya sacaste, comunicate con la clínica.";
const OLD_APPOINTMENTS_CONTACT_COPY =
  "Para reprogramar o cancelar un turno existente, comunicate con la clínica.";

/**
 * Cancels any leftover SCHEDULED appointment carrying this run's unique
 * description so retries or failures never pollute the shared E2E database.
 * @param {import('@playwright/test').Page} page
 * @param {string} description
 */
async function cancelLeftoverBooking(page, description) {
  const token = await readAuthToken(page);
  if (!token) return;
  const headers = { Authorization: `Bearer ${token}` };
  const listRes = await page.request.get(`${backendUrl()}/api/appointments`, {
    headers,
  });
  if (!listRes.ok()) return;
  const appointments = await listRes.json();
  for (const appointment of appointments) {
    if (
      appointment.description === description &&
      appointment.status === "SCHEDULED"
    ) {
      const cancelRes = await page.request.patch(
        `${backendUrl()}/api/appointments/${appointment.id}/cancel`,
        { headers },
      );
      expect(cancelRes.status()).toBe(200);
    }
  }
}

test("guest landing asks for day only, removes old contact copy, states the hours and quarter-hour starts, and preserves date through login into booking", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.locator("#landing-time")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(
    OLD_LANDING_CONTACT_COPY,
  );
  await expect(page.locator("body")).toContainText(
    "de 08:00 a 18:00. La duración depende de la prestación y los turnos empiezan cada 15 minutos.",
  );

  const firstDayRadio = page.locator('input[name="dia"]').first();
  await firstDayRadio.check();
  const selectedDate = await firstDayRadio.inputValue();
  expect(selectedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

  await page.locator('#turno button[type="submit"]').click();

  const dialog = page.locator("dialog.poster-dlg");
  await expect(dialog).toBeVisible();

  const registerLink = dialog.getByRole("link", { name: "Crear cuenta" });
  const registerHref = (await registerLink.getAttribute("href")) || "";
  expect(registerHref).toContain("/users/register?redirectTo=");
  expect(registerHref).toContain("fromCover%3D1");
  expect(registerHref).toContain(encodeURIComponent(selectedDate));

  await dialog.getByRole("link", { name: "Ingresar" }).click();
  await expect(page).toHaveURL(/\/login\?redirectTo=/);

  const loginUrl = new URL(page.url());
  const redirectTarget = loginUrl.searchParams.get("redirectTo") || "";
  expect(redirectTarget).toContain(`date=${selectedDate}`);
  expect(redirectTarget).toContain("fromCover=1");

  const login = new LoginPage(page);
  await login.login(NON_ADMIN_EMAIL, NON_ADMIN_PASSWORD);

  await expect(page).toHaveURL(/\/appointments\/add\?/);
  const bookingUrl = new URL(page.url());
  expect(bookingUrl.searchParams.get("date")).toBe(selectedDate);
  expect(bookingUrl.searchParams.get("fromCover")).toBe("1");
  await expect(page.locator(".patient-from-cover")).toBeVisible();
});

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} date
 */
async function chooseTreatmentDentistAndDay(page, date) {
  await new PatientBookingPage(page).choose({
    treatment: DIRECT_TREATMENT,
    dentist: "E2E Dentist",
    date,
  });
}

/** @param {string} start `HH:mm`, @param {number} minutes */
function shift(start, minutes) {
  const [hours, rest] = start.split(":").map(Number);
  const total = hours * 60 + rest + minutes;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** @param {import('@playwright/test').Page} page */
async function expectBlankBooking(page) {
  await expect(page).toHaveURL(/\/appointments\/add$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Pedir turno" }),
  ).toBeVisible();
  await expect(page.locator(".patient-from-cover")).toHaveCount(0);
  await expect(page.locator(".patient-booking input:checked")).toHaveCount(0);
  await expect(page.locator('input[name="appointmentDate"]')).toHaveValue("");
  await expect(page.locator('input[name="appointmentTime"]')).toHaveValue("");
  await expect(page.locator('input[name="timeChoice"]')).toHaveCount(0);
  await expect(page.locator("#description")).toHaveValue("");
}

test("top-nav Pedir turno after a confirmation starts a blank booking without the booked slot or saved day", async ({
  nonAdminPage,
}, testInfo) => {
  const date = toIsoDate(bookingDate(testInfo));
  const time = bookableTime("patient-journey", testInfo.project.name);
  const description = `E2E rebook ${Date.now()}`;
  const navBook = nonAdminPage
    .locator('header nav[aria-label="Principal"]')
    .getByRole("link", { name: "Pedir turno", exact: true });
  const slot = (/** @type {string} */ value) =>
    nonAdminPage.locator(`input[name="timeChoice"][value="${value}"]`);
  const confirm = async () => {
    await nonAdminPage.fill("#description", description);
    await nonAdminPage.getByRole("button", { name: "Confirmar turno" }).click();
    await expect(nonAdminPage.locator(".patient-done")).toBeVisible();
  };

  try {
    // From the cover: the URL carries the saved day.
    await nonAdminPage.goto(`/appointments/add?date=${date}&fromCover=1`);
    await expect(nonAdminPage.locator(".patient-from-cover")).toBeVisible();
    await chooseTreatmentDentistAndDay(nonAdminPage, date);
    await slot(time).check();
    await confirm();

    await navBook.click();
    await expectBlankBooking(nonAdminPage);

    await chooseTreatmentDentistAndDay(nonAdminPage, date);
    const offered = nonAdminPage.locator('input[name="timeChoice"]');
    await expect(offered.first()).toBeVisible();
    await expect(slot(time)).toHaveCount(0);
    // A different start inside the booked 45 minutes is not offered either.
    await expect(slot(shift(time, 15))).toHaveCount(0);
    await expect(slot(shift(time, 45))).toHaveCount(1);

    // Same URL again: the nav link points at the page already open.
    const secondTime = await offered.first().inputValue();
    await slot(secondTime).check();
    await confirm();

    await navBook.click();
    await expectBlankBooking(nonAdminPage);
    await chooseTreatmentDentistAndDay(nonAdminPage, date);
    await expect(offered.first()).toBeVisible();
    await expect(slot(secondTime)).toHaveCount(0);
  } finally {
    await cancelLeftoverBooking(nonAdminPage, description).catch((error) =>
      expect.soft(error, "cleanup of rebook bookings").toBeUndefined(),
    );
  }
});

test("patient flat nav, home next-appointment poster, directory preselection, availability booking, confirmation, and self-cancellation", async ({
  nonAdminPage,
}, testInfo) => {
  const date = toIsoDate(bookingDate(testInfo));
  const time = bookableTime("patient-journey", testInfo.project.name);
  const seededDate = toIsoDate(nextUtcWeekday());
  const description = `E2E patient journey ${Date.now()}`;
  const [, , dayStr] = date.split("-");
  const dayNumber = String(Number(dayStr));

  try {
    await nonAdminPage.goto("/");

    const mainNav = nonAdminPage.locator('header nav[aria-label="Principal"]');
    await expect(
      mainNav.getByRole("link", { name: "Inicio", exact: true }),
    ).toBeVisible();
    await expect(
      mainNav.getByRole("link", { name: "Mis turnos", exact: true }),
    ).toBeVisible();
    await expect(
      mainNav.getByRole("link", { name: "Odontólogos", exact: true }),
    ).toBeVisible();
    await expect(
      mainNav.getByRole("link", { name: "Pedir turno", exact: true }),
    ).toBeVisible();
    await expect(
      mainNav.locator("button.dropdown-toggle", { hasText: /Mis turnos/i }),
    ).toHaveCount(0);

    await expect(nonAdminPage.locator("h1")).toContainText("Te esperamos,");
    await expect(nonAdminPage.locator(".patient-poster")).toBeVisible();

    await nonAdminPage.goto("/dentists");
    await nonAdminPage
      .getByRole("link", { name: /Pedir turno con .*E2E Dentist/i })
      .click();
    await expect(nonAdminPage).toHaveURL(/\/appointments\/add\?dentistId=/);

    const dentistId = new URL(nonAdminPage.url()).searchParams.get("dentistId");
    expect(dentistId).toBeTruthy();

    const booking = new PatientBookingPage(nonAdminPage);
    await booking.treatment(DIRECT_TREATMENT).click();
    // The preselected professional performs it, so the choice stays.
    await expect(
      nonAdminPage.locator(`input[name="dentistId"][value="${dentistId}"]`),
    ).toBeChecked();

    const dayRadio = nonAdminPage.locator(
      `input[name="dayChoice"][value="${date}"]`,
    );
    const hasDayRadio = (await dayRadio.count()) > 0;
    await Promise.all([
      nonAdminPage.waitForResponse(
        (res) =>
          res.request().method() === "GET" &&
          res.url().includes("/api/appointments/availability") &&
          res.url().includes(`date=${date}`),
      ),
      hasDayRadio ? dayRadio.check() : nonAdminPage.fill("#other-date", date),
    ]);

    const assignedSlotRadio = nonAdminPage.locator(
      `input[name="timeChoice"][value="${time}"]`,
    );
    await expect(assignedSlotRadio).toBeVisible();
    await expect(
      nonAdminPage.locator('input[name="timeChoice"][value="18:00"]'),
    ).toHaveCount(0);
    if (date === seededDate) {
      await expect(
        nonAdminPage.locator('input[name="timeChoice"][value="10:00"]'),
      ).toHaveCount(0);
      // The seeded appointment lasts until 10:45.
      await expect(
        nonAdminPage.locator('input[name="timeChoice"][value="10:30"]'),
      ).toHaveCount(0);
    }

    await assignedSlotRadio.check();
    await nonAdminPage.fill("#description", description);
    await nonAdminPage.getByRole("button", { name: "Confirmar turno" }).click();

    const doneBanner = nonAdminPage.locator(".patient-done");
    await expect(doneBanner).toBeVisible();
    await expect(doneBanner).toContainText("Tu turno está confirmado.");
    await expect(doneBanner).toContainText(`${time}–${shift(time, 45)}`);
    await expect(doneBanner).toContainText(DIRECT_TREATMENT);
    await expect(doneBanner).toContainText(dayNumber);

    await doneBanner.getByRole("link", { name: "Ver mis turnos" }).click();
    await expect(nonAdminPage).toHaveURL(/\/appointments$/);
    await expect(nonAdminPage.locator("body")).not.toContainText(
      OLD_APPOINTMENTS_CONTACT_COPY,
    );

    const upcomingSection = nonAdminPage.locator(
      'section[aria-labelledby="h-next"]',
    );
    const historySection = nonAdminPage.locator(
      'section[aria-labelledby="h-past"]',
    );
    const createdTicket = upcomingSection.locator(".patient-ticket", {
      hasText: description,
    });
    await expect(createdTicket).toBeVisible();
    await expect(createdTicket).toContainText(`${time}–${shift(time, 45)}`);
    await expect(createdTicket).toContainText(DIRECT_TREATMENT);

    const token = await readAuthToken(nonAdminPage);
    expect(token).toBeTruthy();
    const headers = { Authorization: `Bearer ${token}` };

    const listBeforeRes = await nonAdminPage.request.get(
      `${backendUrl()}/api/appointments`,
      { headers },
    );
    expect(listBeforeRes.status()).toBe(200);
    const listBefore = await listBeforeRes.json();
    const createdAppt = listBefore.find(
      (/** @type {any} */ a) => a.description === description,
    );
    expect(createdAppt).toBeTruthy();
    expect(createdAppt.status).toBe("SCHEDULED");
    expect(createdAppt.date).toBe(date);
    expect(createdAppt.time).toBe(time);

    await createdTicket
      .getByRole("button", { name: /Cancelar turno/i })
      .click();
    const cancelDialog = nonAdminPage.locator("dialog.patient-dialog");
    await expect(cancelDialog).toBeVisible();
    await cancelDialog.getByRole("button", { name: "Mantener turno" }).click();
    await expect(cancelDialog).toBeHidden();
    await expect(createdTicket).toBeVisible();

    await createdTicket
      .getByRole("button", { name: /Cancelar turno/i })
      .click();
    await expect(cancelDialog).toBeVisible();
    await cancelDialog.getByRole("button", { name: "Sí, cancelar" }).click();

    await expect(
      nonAdminPage.locator('.alert-success[role="status"]'),
    ).toContainText("Turno cancelado");
    await expect(createdTicket).toHaveCount(0);
    await expect.soft(nonAdminPage.locator("#turnos-msg")).toBeFocused();

    const historyItem = historySection.locator(".patient-past li", {
      hasText: description,
    });
    await expect(historyItem).toBeVisible();
    await expect(historyItem).toContainText("Cancelado");

    const listAfterRes = await nonAdminPage.request.get(
      `${backendUrl()}/api/appointments`,
      { headers },
    );
    expect(listAfterRes.status()).toBe(200);
    const listAfter = await listAfterRes.json();
    const cancelledAppt = listAfter.find(
      (/** @type {any} */ a) => a.id === createdAppt.id,
    );
    expect(cancelledAppt?.status).toBe("CANCELLED");

    const { id: treatmentId } = await bookableTreatment(
      nonAdminPage,
      DIRECT_TREATMENT,
    );
    const availabilityRes = await nonAdminPage.request.get(
      `${backendUrl()}/api/appointments/availability?dentistId=${encodeURIComponent(dentistId || "")}&date=${encodeURIComponent(date)}&treatmentId=${treatmentId}`,
      { headers },
    );
    expect(availabilityRes.status()).toBe(200);
    const freeSlots = await availabilityRes.json();
    expect(freeSlots).toContain(time);
  } finally {
    await cancelLeftoverBooking(nonAdminPage, description).catch((error) =>
      expect.soft(error, "cleanup of patient-journey booking").toBeUndefined(),
    );
  }
});

const NARROW_VIEWPORT = { width: 320, height: 640 };

test("compact menu closes after navigating, including to the current page", async ({
  nonAdminPage,
}) => {
  await nonAdminPage.setViewportSize(NARROW_VIEWPORT);
  await nonAdminPage.goto("/");

  const toggler = nonAdminPage.getByRole("button", {
    name: "Abrir menú de navegación",
  });
  const menu = nonAdminPage.locator("#navbarSupportedContent");

  // First pass changes page, second one points at the page already open.
  for (const pass of ["other page", "same page"]) {
    await toggler.click();
    // Bootstrap ignores toggles until its opening transition has finished.
    await expect(menu).toHaveClass(/\bcollapse\b.*\bshow\b/);
    await menu.getByRole("link", { name: "Mis turnos", exact: true }).click();
    await expect(nonAdminPage).toHaveURL(/\/appointments$/);
    await expect(menu, pass).toBeHidden();
    await expect(toggler, pass).toHaveAttribute("aria-expanded", "false");
  }
});

test("narrow booking and cancellation move focus to their confirmation, which survives a failed list reload", async ({
  nonAdminPage,
}, testInfo) => {
  const date = toIsoDate(bookingDate(testInfo));
  const description = `E2E focus ${Date.now()}`;
  await nonAdminPage.setViewportSize(NARROW_VIEWPORT);

  try {
    await nonAdminPage.goto("/appointments/add");

    // A split two-digit day renders its text as more than one line box.
    const dayNumbers = nonAdminPage.locator(".patient-day b");
    await expect(dayNumbers.first()).toBeVisible();
    const days = await dayNumbers.evaluateAll((nodes) =>
      nodes.map((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return {
          text: (node.textContent || "").trim(),
          lines: range.getClientRects().length,
        };
      }),
    );
    expect(days.some((day) => day.text.length === 2)).toBe(true);
    expect.soft(days.filter((day) => day.lines !== 1)).toEqual([]);

    await chooseTreatmentDentistAndDay(nonAdminPage, date);
    // The page scrolls smoothly, and WebKit can move a radio out from under
    // the pointer mid-click: bring it into view and let the scroll end first.
    const firstTime = nonAdminPage.locator('input[name="timeChoice"]').first();
    await firstTime.scrollIntoViewIfNeeded();
    await waitForScrollToSettle(nonAdminPage);
    await firstTime.check();
    await nonAdminPage.fill("#description", description);
    await nonAdminPage.getByRole("button", { name: "Confirmar turno" }).click();

    const heading = nonAdminPage.getByRole("heading", {
      level: 1,
      name: /Tu turno está confirmado/,
    });
    await expect(heading).toBeVisible();
    await expect.soft(heading).toBeFocused();
    await expect.soft(heading).toBeInViewport({ ratio: 1 });

    await nonAdminPage.goto("/appointments");
    const ticket = nonAdminPage.locator(".patient-ticket", {
      hasText: description,
    });
    await ticket.getByRole("button", { name: /Cancelar turno/i }).click();

    // Fail only the list reload that follows the cancellation: keep the real
    // page data and add the load function's own recoverable `error` field.
    let failedReloads = 0;
    await nonAdminPage.route("**/appointments/__data.json*", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      const node = body.nodes.find(
        (/** @type {any} */ n) => n?.data?.[0]?.appointments !== undefined,
      );
      node.data[0].error = node.data.length;
      node.data.push("Error al cargar turnos");
      failedReloads += 1;
      await route.fulfill({ response, json: body });
    });
    // Confirm by keyboard from the bottom of the page: the result is above.
    await nonAdminPage.evaluate(() =>
      window.scrollTo({
        top: document.documentElement.scrollHeight,
        behavior: "instant",
      }),
    );
    await nonAdminPage
      .locator("dialog.patient-dialog")
      .getByRole("button", { name: "Sí, cancelar" })
      .press("Enter");

    await expect(
      nonAdminPage.getByText("No pudimos cargar tus turnos"),
    ).toBeVisible();
    expect(failedReloads).toBeGreaterThan(0);

    const message = nonAdminPage.locator("#turnos-msg");
    await expect.soft(message).toContainText("Turno cancelado");
    await expect.soft(message).toBeFocused();
    await expect.soft(message).toBeInViewport({ ratio: 1 });
    await expect
      .poll(() => nonAdminPage.evaluate(() => window.scrollY))
      .toBe(0);
  } finally {
    await nonAdminPage.unrouteAll({ behavior: "ignoreErrors" });
    await cancelLeftoverBooking(nonAdminPage, description).catch((error) =>
      expect.soft(error, "cleanup of focus booking").toBeUndefined(),
    );
  }
});

/**
 * Resolves once the page stops scrolling, so a position that is only passed
 * through cannot satisfy a viewport assertion.
 * @param {import('@playwright/test').Page} page
 */
async function waitForScrollToSettle(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        let last = window.scrollY;
        let since = performance.now();
        const sample = (/** @type {number} */ now) => {
          if (window.scrollY !== last) {
            last = window.scrollY;
            since = now;
          }
          if (now - since >= 500) resolve(undefined);
          else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }),
  );
}

test("narrow keyboard cancellation of the last appointment in a long list, confirmed while the page is still scrolling, ends on the visible confirmation", async ({
  nonAdminPage,
  adminPage,
}, testInfo) => {
  const adminToken = await readAuthToken(adminPage);
  expect(adminToken).toBeTruthy();
  /** @type {number[]} */
  const seededIds = [];
  const dates = longListDates(testInfo, 8).map(toIsoDate);
  const time = bookableTime("patient-long-list", testInfo.project.name);
  const description = `E2E long list ${Date.now()}`;
  await nonAdminPage.setViewportSize(NARROW_VIEWPORT);

  try {
    const token = await readAuthToken(nonAdminPage);
    expect(token).toBeTruthy();
    const headers = { Authorization: `Bearer ${token}` };
    const dentistsRes = await nonAdminPage.request.get(
      `${backendUrl()}/api/dentists`,
      { headers },
    );
    expect(dentistsRes.status()).toBe(200);
    // The same full-name match as the dentist label chosen in the UI.
    const matches = (await dentistsRes.json()).filter((/** @type {any} */ d) =>
      `${d.firstName} ${d.lastName}`.includes("E2E Dentist"),
    );
    expect(matches).toHaveLength(1);
    const [dentist] = matches;
    const { id: treatmentId } = await bookableTreatment(
      nonAdminPage,
      DIRECT_TREATMENT,
    );
    for (const date of dates) {
      const created = await nonAdminPage.request.post(
        `${backendUrl()}/api/appointments`,
        {
          headers,
          // The backend replaces patientId with the signed-in patient.
          data: {
            dentistId: dentist.id,
            patientId: 1,
            treatmentId,
            date,
            time,
            description,
          },
        },
      );
      expect(created.status(), `seeding ${date} ${time}`).toBe(201);
      const { id } = await created.json();
      expect(id).toBeGreaterThan(0);
      seededIds.push(id);
    }

    // Idle network: the cancel buttons only work once the page has hydrated.
    await nonAdminPage.goto("/appointments", { waitUntil: "networkidle" });
    const tickets = nonAdminPage.locator(".patient-ticket");
    const own = tickets.filter({ hasText: description });
    await expect(own).toHaveCount(dates.length);
    const last = tickets.last();
    await expect(last).toContainText(description);
    const trigger = last.getByRole("button", { name: /Cancelar turno/i });
    await expect(trigger).not.toBeInViewport();

    // No waits for the scroll that focusing the far-away button starts.
    await trigger.press("Enter");
    await nonAdminPage
      .locator("dialog.patient-dialog")
      .getByRole("button", { name: "Sí, cancelar" })
      .press("Enter");

    await expect(own).toHaveCount(dates.length - 1);
    const message = nonAdminPage.locator("#turnos-msg");
    await expect(message).toContainText("Turno cancelado");
    await waitForScrollToSettle(nonAdminPage);
    await expect.soft(message).toBeFocused();
    await expect.soft(message).toBeInViewport({ ratio: 1 });
  } finally {
    // Cancelled rows still count towards pagination in the admin workflows.
    for (const id of seededIds) {
      const deleted = await adminPage.request.delete(
        `${backendUrl()}/api/appointments/${id}`,
        { headers: { Authorization: `Bearer ${adminToken}` } },
      );
      expect.soft(deleted.status(), `cleanup of appointment ${id}`).toBe(204);
    }
  }
});
