// Page object for /dashboard (frontend/src/routes/dashboard/+page.svelte).
// Reads seeded backend values from the four stats cards and the upcoming
// appointments panel — never a bare heading, per design.md.
import { installCanvasAxisObserver } from "../fixtures/canvas-axis-observer.js";
export class DashboardPage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    this.page = page;
  }

  async goto() {
    await this.page.addInitScript({
      content: `(${installCanvasAxisObserver.toString()})(document);`,
    });
    await this.page.goto("/dashboard");
  }

  /** @param {string} key */
  statValue(key) {
    return this.page.locator(`#stats-cards [data-stat="${key}"]`);
  }

  /** @param {number} index */
  statsCard(index) {
    return this.page.locator("#stats-cards .admin-kpi-value").nth(index);
  }

  async stats() {
    return {
      todayAppointments: Number(
        (await this.statValue("todayAppointments").textContent())?.trim() ||
          "0",
      ),
      totalAppointments: Number(
        (await this.statValue("totalAppointments").textContent())?.trim() ||
          "0",
      ),
      totalDentists: Number(
        (await this.statValue("totalDentists").textContent())?.trim() || "0",
      ),
      totalPatients: Number(
        (await this.statValue("totalPatients").textContent())?.trim() || "0",
      ),
    };
  }

  upcomingAppointmentItems() {
    return this.page.locator("#upcoming-appointments .admin-upcoming-item");
  }

  emptyUpcomingMessage() {
    return this.page.locator("#upcoming-appointments", {
      hasText: "Todavía no hay turnos próximos",
    });
  }

  filterFromInput() {
    return this.page.locator("#filter-from");
  }

  filterToInput() {
    return this.page.locator("#filter-to");
  }

  filterDentistSelect() {
    return this.page.locator("#filter-dentist");
  }

  applyFiltersButton() {
    return this.page.locator("#apply-filters");
  }

  filterErrorBanner() {
    return this.page.locator("#filter-error");
  }

  refreshButton() {
    return this.page.getByRole("button", { name: /Refrescar/ });
  }

  clearFiltersLink() {
    return this.page.getByRole("link", { name: /Limpiar/ });
  }

  statusChart() {
    return this.page.locator("#statusChart");
  }

  statusChartRendered() {
    return this.page.locator("#statusChart .admin-bar-chart");
  }

  statusChartEmpty() {
    return this.page.locator("#statusChart-empty");
  }

  dentistChart() {
    return this.page.locator("#dentistChart");
  }

  dentistChartRendered() {
    return this.page.locator("#dentistChart .admin-bar-chart");
  }

  dentistChartEmpty() {
    return this.page.locator("#dentistChart-empty");
  }

  dailyLoadChartRendered() {
    return this.page.locator("#dailyLoadChart .admin-bar-chart");
  }

  dailyLoadChartEmpty() {
    return this.page.locator("#dailyLoadChart-empty");
  }

  /**
   * Reads the rendered HTML/CSS bar labels from a dashboard chart section.
   * @param {string} chartId
   * @returns {Promise<string[]>}
   */
  async barLabels(chartId) {
    const texts = await this.page
      .locator(`#${chartId} .admin-bar-label`)
      .allTextContents();
    return texts.map((t) => t.trim());
  }

  monthlyChartRendered() {
    return this.page.locator("#appointmentsChart .uplot");
  }

  /**
   * @param {string} chartId
   * @returns {Promise<string[]>}
   */
  async xAxisLabels(chartId) {
    await this.page.waitForFunction(
      (id) => window.__e2eCanvasAxisObserver?.completedLabels(id) !== undefined,
      chartId,
    );
    return this.page.evaluate((id) => {
      const labels = window.__e2eCanvasAxisObserver.completedLabels(id) || [];
      window.__e2eCanvasAxisObserver.reset(id);
      return labels;
    }, chartId);
  }

  /**
   * Fills the date-range inputs and submits the filter form, waiting for the
   * resulting navigation (native GET form submission → new URL with the
   * filter query params).
   * @param {{ from?: string, to?: string }} range
   */
  async applyDateRangeFilter({ from, to }) {
    if (from !== undefined) await this.filterFromInput().fill(from);
    if (to !== undefined) await this.filterToInput().fill(to);
    await Promise.all([
      this.page.waitForURL(/\/dashboard\?/),
      this.applyFiltersButton().click(),
    ]);
  }
}
