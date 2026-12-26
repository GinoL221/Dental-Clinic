import { defineConfig, devices } from "@playwright/test";

// Full-stack mode: the process runner (tests/fullstack/run-fullstack.js)
// starts and tears down the real backend/frontend, so this config does NOT
// declare a `webServer` — that would double-manage the same services and
// silently reintroduce the reuse/readiness gaps the runner exists to close.
// Kept fully independent from playwright.config.js (mock mode, task 2.8):
// separate testDir, separate report/output directories, one worker.
export default defineConfig({
  testDir: "tests/fullstack",
  testMatch: /.*\.spec\.js/,
  // process-runner.spec.js is a node:test file (task 2.1-2.6), not a
  // Playwright spec: importing 'node:test' auto-runs its tests as a side
  // effect of module evaluation, so it must never be collected here.
  testIgnore: "**/process-runner.spec.js",
  fullyParallel: false,
  workers: 1,
  expect: {
    timeout: 10_000,
  },
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report-fullstack", open: "never" }],
  ],
  outputDir: "test-results-fullstack",
  use: {
    baseURL: process.env.E2E_FRONTEND_URL || "http://127.0.0.1:4173",
    // Never set `retries` here: journeys like booking.spec.js mutate real
    // backend state, so a retry could fail spuriously against the mutated DB.
    // Disable traces in CI so failure artifacts uploaded by GitHub Actions
    // never contain E2E passwords or authToken JWT cookies.
    trace: process.env.CI ? "off" : "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    // Real UI login only (task 3.1/3.2); produces the admin/patient storage
    // states booking.spec.js and authorization.spec.js reuse via fixtures/e2e.js.
    {
      name: "setup",
      testMatch: /auth\.setup\.js/,
      use: {
        ...devices["Desktop Chrome"],
        trace: "off",
        screenshot: "off",
      },
    },
    {
      name: "fullstack-chromium",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
      // A project-level testIgnore REPLACES the top-level one (takeFirst, not
      // a merge — lib/common/index.js:654), so the process-runner exclusion
      // MUST be restated here or that node:test file gets collected again.
      testIgnore: ["**/process-runner.spec.js", "**/responsive.spec.js"],
    },
    {
      // Device preset, not setViewportSize: only a preset supplies isMobile +
      // hasTouch, and therefore meta-viewport emulation and touch pointers.
      name: "mobile-fullstack-chromium",
      use: { ...devices["Pixel 5"] },
      dependencies: ["setup"],
      testMatch: /responsive\.spec\.js/,
    },
    ...(process.env.E2E_ENABLE_FIREFOX === "1"
      ? [
          {
            // Focused Gecko/Firefox desktop smoke coverage across auth,
            // authorization, booking, and role-locked forms. Enabled via
            // E2E_ENABLE_FIREFOX=1 or CI.
            name: "fullstack-firefox",
            use: { ...devices["Desktop Firefox"] },
            dependencies: ["setup"],
            testMatch:
              /(auth|authorization|booking|patient-journey|role-locked-forms)\.spec\.js/,
          },
        ]
      : []),
    ...(process.env.E2E_ENABLE_WEBKIT === "1"
      ? [
          {
            // Focused Safari/iOS WebKit coverage for responsive tables,
            // ::before pseudo-elements, and touch targets. Enabled on demand
            // (E2E_ENABLE_WEBKIT=1) or via CI WebKit installation so default
            // Chromium-only local runs stay fast.
            name: "mobile-fullstack-webkit",
            use: { ...devices["iPhone 13"] },
            dependencies: ["setup"],
            testMatch: /responsive\.spec\.js/,
          },
        ]
      : []),
  ],
});
