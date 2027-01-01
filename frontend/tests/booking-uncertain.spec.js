import { expect, test } from "./own-stack.js";

/** @param {string} backendUrl */
async function countPatientAppointments(backendUrl) {
  const response = await fetch(`${backendUrl}/api/appointments`, {
    headers: { Authorization: "Bearer mock-patient-token" },
  });
  expect(response.ok).toBe(true);
  return (await response.json()).length;
}

/** @param {import('@playwright/test').Page} page */
async function openBooking(page) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.fill("#email", "patient@dentalclinic.com");
  await page.fill("#password", "Patient123!");
  await page.click('.auth-form button[type="submit"]');
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/appointments/add?dentistId=2");
  await page.waitForLoadState("networkidle");
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {number} dayIndex
 */
async function chooseSlot(page, dayIndex) {
  await page.getByRole("radio", { name: /^Control/ }).check();
  await page.locator(".patient-day").nth(dayIndex).click();
  const slot = page.locator(".patient-times .patient-choice").first();
  await slot.click();
  return (await slot.innerText()).trim().split("–")[0];
}

/**
 * Records every POST the browser sends to the booking action.
 * @param {import('@playwright/test').Page} page
 */
function trackBookingPosts(page) {
  /** @type {string[]} */
  const posts = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/appointments/add"
    ) {
      posts.push(request.url());
    }
  });
  return posts;
}

/**
 * Tries every way the patient has to send the form again.
 * @param {import('@playwright/test').Page} page
 */
async function attemptResubmit(page) {
  // A different slot must not unlock the form.
  await chooseSlot(page, 4);
  await expect(
    page.getByRole("button", { name: "Confirmar turno" }),
  ).toBeDisabled();
  await page.locator('input[name="timeChoice"]').first().press("Enter");
  await page.locator("#other-date").press("Enter");
  // Bypasses the disabled button, so the submit handler itself must refuse.
  await page
    .locator("form.patient-booking")
    .evaluate((form) => /** @type {HTMLFormElement} */ (form).requestSubmit());
}

/** @param {import('@playwright/test').Page} page */
async function expectUncertainFeedback(page) {
  const feedback = page.locator("#form-alert");
  await expect(feedback).toContainText("No sabemos si el turno se guardó");
  await expect(feedback).toBeFocused();
  await expect(feedback).toBeInViewport();
  await expect(
    page.getByRole("link", { name: "Revisar Mis turnos" }),
  ).toHaveAttribute("href", "/appointments");
}

test.describe("Reserva con resultado incierto (Mock E2E)", () => {
  test("una respuesta perdida no permite un segundo envío hasta revisar Mis turnos", async ({
    page,
    stack,
  }) => {
    await openBooking(page);
    const posts = trackBookingPosts(page);
    const before = await countPatientAppointments(stack.backendUrl);
    // The booking reaches the server, but the browser never gets the answer.
    await page.route("**/appointments/add*", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await route.fetch();
      await route.abort("connectionreset");
    });

    const time = await chooseSlot(page, 2);
    await page.getByRole("button", { name: "Confirmar turno" }).click();

    await expectUncertainFeedback(page);
    await attemptResubmit(page);
    expect(posts).toHaveLength(1);

    await page.unroute("**/appointments/add*");
    await page.getByRole("link", { name: "Revisar Mis turnos" }).click();
    await expect(page).toHaveURL(/\/appointments$/);
    await expect(page.locator("main")).toContainText(time);
    // Loading "Mis turnos" gives any stray request time to have been sent.
    expect(posts).toHaveLength(1);
    expect(await countPatientAppointments(stack.backendUrl)).toBe(before + 1);

    await page
      .getByRole("navigation")
      .getByRole("link", { name: "Pedir turno" })
      .click();
    await expect(page).toHaveURL(/\/appointments\/add$/);
    await expect(
      page.getByRole("link", { name: "Revisar Mis turnos" }),
    ).toHaveCount(0);
    await page.getByRole("radio", { name: /^Control/ }).check();
    await page.getByRole("radio", { name: /González/ }).check();
    await chooseSlot(page, 5);
    await page.getByRole("button", { name: "Confirmar turno" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Tu turno está confirmado",
    );
    expect(posts).toHaveLength(2);
    expect(await countPatientAppointments(stack.backendUrl)).toBe(before + 2);
  });

  test("el resultado incierto del servidor no recarga la página y sobrevive a «Pedir turno»", async ({
    page,
  }) => {
    await openBooking(page);
    const posts = trackBookingPosts(page);
    await page.route("**/appointments/add*", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      // The action's uncertain contract, serialized as SvelteKit sends it.
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          type: "success",
          status: 200,
          data: JSON.stringify([
            { success: 1, conflict: 1, uncertain: 2 },
            false,
            true,
          ]),
        }),
      });
    });
    /** @type {string[]} */
    const reloads = [];
    page.on("request", (request) => {
      if (request.url().includes("__data.json")) reloads.push(request.url());
    });

    await chooseSlot(page, 2);
    await page.getByRole("button", { name: "Confirmar turno" }).click();

    await expectUncertainFeedback(page);
    expect(reloads).toEqual([]);

    await page
      .getByRole("navigation")
      .getByRole("link", { name: "Pedir turno" })
      .click();
    await expect(page).toHaveURL(/\/appointments\/add$/);
    await page.getByRole("radio", { name: /^Control/ }).check();
    await page.getByRole("radio", { name: /González/ }).check();
    await attemptResubmit(page);
    expect(posts).toHaveLength(1);
    await expect(
      page.getByRole("link", { name: "Revisar Mis turnos" }),
    ).toBeVisible();

    await page.getByRole("link", { name: "Revisar Mis turnos" }).click();
    await expect(page).toHaveURL(/\/appointments$/);
    expect(posts).toHaveLength(1);
  });
});
