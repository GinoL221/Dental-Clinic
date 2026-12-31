// Full-stack dashboard filter-controls journey (PR 3, tasks 3.8-3.9). Reuses
// the admin session created by auth.setup.js (adminPage fixture) — auth.spec.js
// already proves login itself. Uses a far-future date range (guaranteed to
// match zero seeded/booked appointments) so these assertions never depend on
// what booking.spec.js or any other spec has created in the shared backend.
import {
  test,
  expect,
  backendUrl,
  readAuthToken,
  longListDates,
  toIsoDate,
  bookableTreatment,
  DIRECT_TREATMENT,
} from "./fixtures/e2e.js";
import { DashboardPage } from "./pages/dashboard.js";

const NO_MATCH_FROM = "2099-01-01";
const NO_MATCH_TO = "2099-01-02";
const NON_ADMIN_EMAIL = process.env.E2E_NON_ADMIN_EMAIL || "";

test("filter round trip via URL params narrows the snapshot and survives a reload", async ({
  adminPage,
}) => {
  const dashboard = new DashboardPage(adminPage);
  await dashboard.goto();

  await dashboard.applyDateRangeFilter({
    from: NO_MATCH_FROM,
    to: NO_MATCH_TO,
  });
  await expect(adminPage).toHaveURL(
    new RegExp(
      `/dashboard\\?from=${NO_MATCH_FROM}&to=${NO_MATCH_TO}(&dentistId=)?$`,
    ),
  );
  const stats = await dashboard.stats();
  expect(stats.totalAppointments).toBe(0);

  // Reload: the filter bar must rehydrate from the URL, not reset.
  await adminPage.reload();
  await expect(dashboard.filterFromInput()).toHaveValue(NO_MATCH_FROM);
  await expect(dashboard.filterToInput()).toHaveValue(NO_MATCH_TO);
  const statsAfterReload = await dashboard.stats();
  expect(statsAfterReload.totalAppointments).toBe(0);
});

test("back button restores the unfiltered dashboard", async ({ adminPage }) => {
  const dashboard = new DashboardPage(adminPage);
  await dashboard.goto();
  await expect(adminPage).toHaveURL(/\/dashboard$/);

  await dashboard.applyDateRangeFilter({
    from: NO_MATCH_FROM,
    to: NO_MATCH_TO,
  });
  await expect(adminPage).toHaveURL(/\/dashboard\?from=/);

  await adminPage.goBack();
  await expect(adminPage).toHaveURL(/\/dashboard$/);
  await expect(dashboard.filterFromInput()).toHaveValue("");
  await expect(dashboard.filterToInput()).toHaveValue("");
});

test("Refrescar preserves the active filter", async ({ adminPage }) => {
  const dashboard = new DashboardPage(adminPage);
  await dashboard.goto();
  await dashboard.applyDateRangeFilter({
    from: NO_MATCH_FROM,
    to: NO_MATCH_TO,
  });
  const filteredUrl = adminPage.url();

  await dashboard.refreshButton().click();
  await expect(adminPage).toHaveURL(filteredUrl);
  await expect(dashboard.filterFromInput()).toHaveValue(NO_MATCH_FROM);
  await expect(dashboard.filterToInput()).toHaveValue(NO_MATCH_TO);
});

test("#filter-error becomes visible on an inverted date range and the page keeps rendering", async ({
  adminPage,
}) => {
  const dashboard = new DashboardPage(adminPage);
  await dashboard.goto();

  await dashboard.applyDateRangeFilter({
    from: NO_MATCH_TO,
    to: NO_MATCH_FROM,
  });
  await expect(dashboard.filterErrorBanner()).toBeVisible();
  await expect(adminPage.locator("#stats-cards")).toBeVisible();
});

// PR 4 — breakdown charts (status/dentist) and the reactive-refill fix.
// The unfiltered/default dashboard always has at least one seeded appointment
// (E2eDataInitializer) plus whatever booking.spec.js has booked, so the
// default view is guaranteed to have both a non-zero status entry and at
// least one active dentist — real rendered data, not just an empty guard.

test("status breakdown and daily load bar charts render when data exists", async ({
  adminPage,
}) => {
  const dashboard = new DashboardPage(adminPage);
  await dashboard.goto();

  await expect(dashboard.statusChartRendered()).toBeVisible();
  await expect(dashboard.statusChartEmpty()).toHaveCount(0);
  await expect(dashboard.dailyLoadChartRendered()).toBeVisible();

  const statusLabels = await dashboard.barLabels("statusChart");
  expect(statusLabels).toEqual([
    "Programado",
    "En curso",
    "Completado",
    "Cancelado",
  ]);

  const dailyLabels = await dashboard.barLabels("dailyLoadChart");
  expect(dailyLabels.length).toBeGreaterThan(0);
  expect(new Set(dailyLabels).size).toBe(dailyLabels.length);
});

test("dentist breakdown bar chart renders when data exists", async ({
  adminPage,
}) => {
  const dashboard = new DashboardPage(adminPage);
  await dashboard.goto();

  await expect(dashboard.dentistChartRendered()).toBeVisible();
  await expect(dashboard.dentistChartEmpty()).toHaveCount(0);

  const dentistLabels = await dashboard.barLabels("dentistChart");
  expect(dentistLabels.length).toBeGreaterThan(0);
  expect(new Set(dentistLabels).size).toBe(dentistLabels.length);
});

test("an empty breakdown renders the empty state without an uncaught JS error", async ({
  adminPage,
}) => {
  const pageErrors = /** @type {Error[]} */ ([]);
  adminPage.on("pageerror", (err) => pageErrors.push(err));

  const dashboard = new DashboardPage(adminPage);
  await dashboard.goto();

  // Wait for client rendering so hydration cannot reset the first date.
  await expect(dashboard.statusChartRendered()).toBeVisible();

  // A far-future range matches zero appointments, so the dentist breakdown
  // and daily load chart render their explicit empty states.
  await dashboard.applyDateRangeFilter({
    from: NO_MATCH_FROM,
    to: NO_MATCH_TO,
  });

  const submitted = new URL(adminPage.url()).searchParams;
  expect(submitted.get("from")).toBe(NO_MATCH_FROM);
  expect(submitted.get("to")).toBe(NO_MATCH_TO);
  await expect(dashboard.dentistChartEmpty()).toBeVisible();
  await expect(dashboard.dentistChart()).toHaveCount(0);
  await expect(dashboard.dailyLoadChartEmpty()).toBeVisible();
  await expect(adminPage.locator("#stats-cards")).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("widening a filter that emptied the dentist chart brings it back", async ({
  adminPage,
}) => {
  const dashboard = new DashboardPage(adminPage);
  await dashboard.goto();
  await expect(dashboard.dentistChartRendered()).toBeVisible();

  await dashboard.applyDateRangeFilter({
    from: NO_MATCH_FROM,
    to: NO_MATCH_TO,
  });
  await expect(dashboard.dentistChartEmpty()).toBeVisible();
  await expect(dashboard.dentistChartRendered()).toHaveCount(0);

  await Promise.all([
    adminPage.waitForURL(/\/dashboard$/),
    dashboard.clearFiltersLink().click(),
  ]);
  await expect(dashboard.dentistChartRendered()).toBeVisible();
  await expect(dashboard.dentistChartEmpty()).toHaveCount(0);
});

test("dashboard 1-click transitions surface real 409 conflicts, complete active rows, and cancel via modal", async ({
  adminPage,
}, testInfo) => {
  const token = await readAuthToken(adminPage);
  expect(token).toBeTruthy();
  const headers = { Authorization: `Bearer ${token}` };

  const [patientsRes, dentistsRes] = await Promise.all([
    adminPage.request.get(`${backendUrl()}/api/patients`, { headers }),
    adminPage.request.get(`${backendUrl()}/api/dentists`, { headers }),
  ]);
  expect(patientsRes.ok()).toBe(true);
  expect(dentistsRes.ok()).toBe(true);
  const patients = await patientsRes.json();
  const dentists = await dentistsRes.json();
  const patient = patients.find(
    (/** @type {any} */ p) => p.email === NON_ADMIN_EMAIL,
  );
  const dentist = dentists.find(
    (/** @type {any} */ d) => d.email === "e2e.dentist@dentalclinic.test",
  );
  expect(patient?.id).toBeTruthy();
  expect(dentist?.id).toBeTruthy();

  const [day] = longListDates(testInfo, 1);
  const isoDate = toIsoDate(day);
  /** @type {number[]} */
  const createdIds = [];
  const { id: treatmentId } = await bookableTreatment(
    adminPage,
    DIRECT_TREATMENT,
  );

  try {
    const firstRes = await adminPage.request.post(
      `${backendUrl()}/api/appointments`,
      {
        headers,
        data: {
          patientId: patient.id,
          dentistId: dentist.id,
          treatmentId,
          date: isoDate,
          time: "08:00",
          description: `E2E dash conflict A ${Date.now()}`,
        },
      },
    );
    expect(firstRes.status()).toBe(201);
    const first = await firstRes.json();
    createdIds.push(first.id);

    const secondRes = await adminPage.request.post(
      `${backendUrl()}/api/appointments`,
      {
        headers,
        data: {
          patientId: patient.id,
          dentistId: dentist.id,
          treatmentId,
          date: isoDate,
          time: "08:45",
          description: `E2E dash conflict B ${Date.now()}`,
        },
      },
    );
    expect(secondRes.status()).toBe(201);
    const second = await secondRes.json();
    createdIds.push(second.id);

    const dashboard = new DashboardPage(adminPage);
    await dashboard.goto();
    await dashboard.applyDateRangeFilter({ from: isoDate, to: isoDate });

    const firstRow = adminPage.locator(
      `#upcoming-appointments .admin-upcoming-item[data-id="${first.id}"]`,
    );
    const secondRow = adminPage.locator(
      `#upcoming-appointments .admin-upcoming-item[data-id="${second.id}"]`,
    );
    await expect(firstRow).toBeVisible();
    await expect(secondRow).toBeVisible();

    // Simulate another tab starting the first appointment before this tab clicks Iniciar on the second.
    const raceRes = await adminPage.request.patch(
      `${backendUrl()}/api/appointments/${first.id}/status`,
      { headers, data: { status: "IN_PROGRESS" } },
    );
    expect(raceRes.ok()).toBe(true);

    await secondRow.getByRole("button", { name: /Iniciar/i }).click();
    const statusErr = adminPage.locator("#status-error");
    await expect(statusErr).toBeVisible();
    await expect(statusErr).toHaveClass(/alert-warning/);
    await expect(adminPage.locator("#dash-msg .alert-success")).toHaveCount(0);

    // Reloading reflects the active appointment and disables Iniciar on the second row.
    await adminPage.reload();
    await expect(
      firstRow.locator(".admin-chip-progress", { hasText: "En curso" }),
    ).toBeVisible();
    await expect(
      secondRow.getByRole("button", { name: /Iniciar/i }),
    ).toBeDisabled();
    await expect(secondRow.locator(".admin-upcoming-conflict")).toContainText(
      "En curso con",
    );

    // 1-click Completar on active row removes it from upcoming.
    await firstRow.getByRole("button", { name: /Completar/i }).click();
    await expect(adminPage.locator("#dash-msg .alert-success")).toBeVisible();
    await expect(firstRow).toHaveCount(0);

    // Modal Cancelar on remaining row removes it from upcoming.
    await secondRow.getByRole("button", { name: /Cancelar/i }).click();
    const dialog = adminPage.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Sí, cancelar" }).click();
    await expect(secondRow).toHaveCount(0);
  } finally {
    for (const id of createdIds) {
      await adminPage.request.delete(`${backendUrl()}/api/appointments/${id}`, {
        headers,
      });
    }
  }
});
