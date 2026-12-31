// Playwright browser-journey fixtures for the full-stack suite (PR3):
// role-based storage-state sessions, and helpers for auth.setup.js /
// auth,booking,authorization.spec.js. PR2's process-runner-only helpers
// (spawnFakeService, occupyPort, isPortFree, validEnv, etc.) live in
// ./process-runner-fixtures.js instead — split out for one coherent
// purpose per file.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test as base, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const authDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  ".auth",
);
export const AUTH_DIR = authDir;
export const ADMIN_STORAGE_STATE = path.join(authDir, "admin.json");
export const NON_ADMIN_STORAGE_STATE = path.join(authDir, "patient.json");
export const DENTIST_STORAGE_STATE = path.join(authDir, "dentist.json");

export function backendUrl() {
  return process.env.E2E_BACKEND_URL || "http://127.0.0.1:8080";
}

// Same algorithm as the backend's E2eProfileBoundary.nextUtcWeekday: tomorrow
// in UTC, skipping Saturday/Sunday. Keeps the booking spec's slot in step
// with the seeded appointment's date without guessing at a fixed calendar day.
/** @param {Date} [from] */
export function nextUtcWeekday(from = new Date()) {
  const date = new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()),
  );
  date.setUTCDate(date.getUTCDate() + 1);
  while (date.getUTCDay() === 0 || date.getUTCDay() === 6) {
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return date;
}

// Repeats and retries of a run share the database, so each gets its own weekday
// after the seeded one. The Cantor pairing is unique for any pair and maps the
// first run (0, 0) to the seeded appointment's date.
/**
 * @param {{ repeatEachIndex: number, retry: number }} testInfo
 * @param {Date} [from]
 */
export function bookingDate({ repeatEachIndex, retry }, from = new Date()) {
  const diagonal = repeatEachIndex + retry;
  const offset = (diagonal * (diagonal + 1)) / 2 + retry;
  let date = nextUtcWeekday(from);
  for (let i = 0; i < offset; i++) date = nextUtcWeekday(date);
  return date;
}

// Long-list journeys need several appointments at once. They start well past
// every other booking (so they sort last) and each repeat/retry gets its own
// block of weekdays.
/**
 * @param {{ repeatEachIndex: number, retry: number }} testInfo
 * @param {number} count
 * @param {Date} [from]
 */
export function longListDates({ repeatEachIndex, retry }, count, from) {
  const diagonal = repeatEachIndex + retry;
  const block = (diagonal * (diagonal + 1)) / 2 + retry;
  let date = new Date(from ?? Date.now());
  date.setUTCDate(date.getUTCDate() + 90);
  for (let i = 0; i < block * count; i++) date = nextUtcWeekday(date);
  return Array.from({ length: count }, () => (date = nextUtcWeekday(date)));
}

const TREATMENT_SCENARIOS = [
  "direct",
  "several-durations",
  "move",
  "overlap",
  "catalogue",
];

// The treatment scenarios get a whole weekday each, per browser and per
// repeat/retry, between the near bookings and the long lists.
/**
 * @param {{ repeatEachIndex: number, retry: number, project: { name: string } }} testInfo
 * @param {string} scenario
 * @param {Date} [from]
 */
export function scenarioDate(testInfo, scenario, from) {
  const index = TREATMENT_SCENARIOS.indexOf(scenario);
  if (index < 0) throw new Error(`No date assigned to ${scenario}`);
  const diagonal = testInfo.repeatEachIndex + testInfo.retry;
  const block = (diagonal * (diagonal + 1)) / 2 + testInfo.retry;
  const browser = testInfo.project.name === "fullstack-firefox" ? 1 : 0;
  const position = (block * 2 + browser) * TREATMENT_SCENARIOS.length + index;
  let date = new Date(from ?? Date.now());
  date.setUTCDate(date.getUTCDate() + 30);
  for (let i = 0; i <= position; i++) date = nextUtcWeekday(date);
  return date;
}

/** @param {Date} date */
export function toIsoDate(date) {
  return date.toISOString().slice(0, 10);
}

// Every booking journey shares the seeded patient, dentist and in-memory
// database across projects, and the seeded appointment owns 10:00-10:45 on the
// next weekday. The direct treatment lasts 45 minutes, so each scenario/project
// run gets a start at least 45 minutes away from every other one; bookingDate
// separates repeats and retries. The database is recreated per runner
// invocation, so reruns cannot collide. Add a slot here when a new run books an
// appointment.
const BOOKING_SLOTS = new Map([
  ["ui-booking/fullstack-chromium", "11:00"],
  ["ui-booking/fullstack-firefox", "11:45"],
  ["status-transition/fullstack-chromium", "12:30"],
  ["delete-flow/fullstack-chromium", "13:15"],
  ["patient-journey/fullstack-chromium", "14:00"],
  ["patient-journey/fullstack-firefox", "14:45"],
  ["patient-long-list/fullstack-chromium", "15:30"],
  ["patient-long-list/fullstack-firefox", "16:15"],
  ["patient-long-list/fullstack-webkit", "17:00"],
]);

/**
 * @param {string} scenario
 * @param {string} projectName Playwright's testInfo.project.name
 */
export function bookableTime(scenario, projectName) {
  const run = `${scenario}/${projectName}`;
  const time = BOOKING_SLOTS.get(run);
  if (!time) throw new Error(`No booking slot assigned to ${run}`);
  return time;
}

// The authToken cookie is httpOnly (unreadable from page JS by design — see
// auth.spec.js), but Playwright's own context API can still read it so the
// booking/authorization specs can call the backend directly with the same
// bearer token the browser session is using, without a second login.
/** @param {import('@playwright/test').Page} page */
export async function readAuthToken(page) {
  const cookies = await page.context().cookies();
  return (
    cookies.find(
      (/** @type {{ name: string, value: string }} */ cookie) =>
        cookie.name === "authToken",
    )?.value ?? null
  );
}

// The catalogue seeded by E2eDataInitializer, both performed by the E2E dentist.
export const DIRECT_TREATMENT = "E2E Consulta";
export const INDICATED_TREATMENT = "E2E Tratamiento";

/**
 * Headers of the session the browser page is using.
 *
 * @param {import('@playwright/test').Page} page
 */
export async function authHeaders(page) {
  const token = await readAuthToken(page);
  expect(token).toBeTruthy();
  return { Authorization: `Bearer ${token}` };
}

/**
 * A treatment this session can book right now.
 *
 * @param {import('@playwright/test').Page} page
 * @param {string} name
 */
export async function bookableTreatment(page, name) {
  const response = await page.request.get(
    `${backendUrl()}/api/treatments/bookable`,
    { headers: await authHeaders(page) },
  );
  expect(response.status()).toBe(200);
  const found = (await response.json()).find(
    (/** @type {any} */ t) => t.name === name,
  );
  expect(found, `${name} is bookable`).toBeTruthy();
  return found;
}

/**
 * Appointments carrying this description, as the session of the page sees them.
 *
 * @param {import('@playwright/test').Page} page
 * @param {string} description
 * @returns {Promise<any[]>}
 */
export async function appointmentsDescribed(page, description) {
  const response = await page.request.get(`${backendUrl()}/api/appointments`, {
    headers: await authHeaders(page),
  });
  expect(response.status()).toBe(200);
  return (await response.json()).filter(
    (/** @type {any} */ a) => a.description === description,
  );
}

/**
 * Deletes only the appointments carrying this run's unique description. The
 * lookup goes through the API so it works even if the test failed early.
 *
 * @param {import('@playwright/test').Page} adminPage
 * @param {string} description
 */
export async function deleteAppointments(adminPage, description) {
  const headers = await authHeaders(adminPage);
  for (const { id } of await appointmentsDescribed(adminPage, description)) {
    const deleted = await adminPage.request.delete(
      `${backendUrl()}/api/appointments/${id}`,
      { headers },
    );
    expect(deleted.status()).toBe(204);
  }
}

// Role-based sessions created by auth.setup.js via real UI login (never
// token injection — see design.md's "Sessions" decision). Reused by
// booking.spec.js (adminPage) and authorization.spec.js (nonAdminPage);
// auth.spec.js itself always performs a fresh UI login with the plain,
// unauthenticated `page` fixture so the explicit login test is never bypassed.
/**
 * @type {import('@playwright/test').Fixtures<
 *   {
 *     adminPage: import('@playwright/test').Page,
 *     nonAdminPage: import('@playwright/test').Page,
 *     dentistPage: import('@playwright/test').Page,
 *   },
 *   {},
 *   import('@playwright/test').PlaywrightTestArgs & import('@playwright/test').PlaywrightTestOptions,
 *   import('@playwright/test').PlaywrightWorkerArgs & import('@playwright/test').PlaywrightWorkerOptions
 * >}
 */
const roleFixtures = {
  adminPage: async ({ browser }, use) => {
    const context = await browser.newContext({
      storageState: ADMIN_STORAGE_STATE,
    });
    const page = await context.newPage();
    await use(page);
    await context.close();
  },
  nonAdminPage: async ({ browser }, use) => {
    const context = await browser.newContext({
      storageState: NON_ADMIN_STORAGE_STATE,
    });
    const page = await context.newPage();
    await use(page);
    await context.close();
  },
  dentistPage: async ({ browser }, use) => {
    const context = await browser.newContext({
      storageState: DENTIST_STORAGE_STATE,
    });
    const page = await context.newPage();
    await use(page);
    await context.close();
  },
};

export const test = base.extend(roleFixtures);

/**
 * Runs an axe-core WCAG 2.0/2.1 A/AA accessibility scan on the current page
 * and fails with a readable summary if any violations are reported.
 * @param {import('@playwright/test').Page} page
 * @param {{ exclude?: string[] }} [options]
 */
export async function expectNoA11yViolations(page, { exclude = [] } = {}) {
  // Wait for finite CSS entrance animations (e.g. .auth-card slideUp 0.6s
  // opacity 0->1) to settle so axe-core computes contrast against final
  // rendered colors without hanging on any infinite animation.
  await page.evaluate(async () => {
    const animations = (document.getAnimations?.() || []).filter((a) => {
      const iterations = a.effect?.getComputedTiming?.().iterations;
      return iterations !== Infinity;
    });
    await Promise.allSettled(animations.map((a) => a.finished));
  });
  let builder = new AxeBuilder({ page }).withTags([
    "wcag2a",
    "wcag2aa",
    "wcag21a",
    "wcag21aa",
  ]);
  for (const selector of exclude) {
    builder = builder.exclude(selector);
  }
  const results = await builder.analyze();
  const summary = results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.map((n) => ({
      target: n.target,
      failureSummary: n.failureSummary,
    })),
  }));
  expect(summary, "Expected zero WCAG A/AA axe-core violations").toEqual([]);
}

export { expect };
