import { spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { test as base, expect } from "@playwright/test";

// Both children bind port 0 and report the port they really got over IPC, so
// readiness can only come from a process this test owns. They exit if the
// Playwright worker disappears.
const EXIT_WITH_PARENT = 'process.on("disconnect", () => process.exit());';

// Preloaded into the mock backend, which only knows its configured port.
const REPORT_LISTENING_PORT = `
  import { Server } from "node:net";
  const listen = Server.prototype.listen;
  Server.prototype.listen = function (...args) {
    this.once("listening", () => process.send(this.address().port));
    return listen.apply(this, args);
  };
  ${EXIT_WITH_PARENT}
`;

// The build is served through Vite's API. It runs in its own process because
// the app reads BACKEND_URL once, when its server modules are first loaded.
const PREVIEW_SERVER = `
  import { preview } from "vite";
  ${EXIT_WITH_PARENT}
  const server = await preview({
    preview: { host: "127.0.0.1", port: 0, strictPort: true },
  });
  process.send(server.httpServer.address().port);
`;

/**
 * Starts a Node child and waits for it to report its own listening port. A
 * spawn failure or an early exit rejects; the test timeout bounds the rest.
 *
 * @param {import('node:child_process').ChildProcess[]} children
 * @param {string[]} args
 * @param {string} cwd
 * @param {Record<string, string>} env
 * @returns {Promise<string>} the child's base URL
 */
function startServer(children, args, cwd, env) {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  children.push(child);
  return new Promise((resolve, reject) => {
    child.once("message", (port) => resolve(`http://127.0.0.1:${port}`));
    child.once("error", reject);
    child.once("exit", (code, signal) =>
      reject(
        new Error(
          `Server exited before listening (${signal ?? code}): ${args}`,
        ),
      ),
    );
  });
}

/** @param {import('node:child_process').ChildProcess} child */
async function stopServer(child) {
  // A child that never spawned has no pid and will never emit "exit".
  if (!child.pid || child.exitCode !== null || child.signalCode !== null)
    return;
  const exited = once(child, "exit");
  child.kill();
  await exited;
}

// Other specs reset the shared mock backend while they run in parallel, which
// would erase the booking under test. Each test here gets its own backend and
// its own preview of the build that `webServer` already produced.
const test = base.extend(
  /** @type {import('@playwright/test').Fixtures<{ stack: { frontendUrl: string, backendUrl: string } }, {}, import('@playwright/test').PlaywrightTestArgs & import('@playwright/test').PlaywrightTestOptions>} */ ({
    // eslint-disable-next-line no-empty-pattern
    stack: async ({}, use, testInfo) => {
      const root = path.join(testInfo.project.testDir, "..");
      /** @type {import('node:child_process').ChildProcess[]} */
      const children = [];
      try {
        const backendUrl = await startServer(
          children,
          [
            "--import",
            `data:text/javascript,${encodeURIComponent(REPORT_LISTENING_PORT)}`,
            "tests/mock-backend.js",
          ],
          root,
          { E2E_BACKEND_PORT: "0" },
        );
        const frontendUrl = await startServer(
          children,
          ["--input-type=module", "--eval", PREVIEW_SERVER],
          root,
          { BACKEND_URL: backendUrl },
        );
        await use({ frontendUrl, backendUrl });
      } finally {
        await Promise.all(children.map(stopServer));
      }
    },
    baseURL: async ({ stack }, use) => use(stack.frontendUrl),
  }),
);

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
  await page.locator(".patient-day").nth(dayIndex).click();
  const slot = page.locator(".patient-times .patient-choice").first();
  await slot.click();
  return (await slot.innerText()).trim();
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
