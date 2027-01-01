// Page object for the staff form of /appointments/add
// (frontend/src/routes/appointments/add/+page.svelte).
import { expect } from "@playwright/test";

export class BookingPage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    this.page = page;
  }

  async goto() {
    await this.page.goto("/appointments/add");
  }

  /** @param {string} text — substring of the option's visible label */
  async selectPatientContaining(text) {
    const value = await this.page
      .locator("#patientSelect option", { hasText: text })
      .getAttribute("value");
    await this.page.selectOption("#patientSelect", value ?? "");
  }

  /** @param {string} text — substring of the option's visible label */
  async selectTreatmentContaining(text) {
    const value = await this.page
      .locator("#treatmentId option", { hasText: text })
      .getAttribute("value");
    await this.page.selectOption("#treatmentId", value ?? "");
  }

  freeTimes() {
    return this.page.getByRole("group", {
      name: "Horarios libres disponibles",
    });
  }

  /** @param {string} text — substring of the option's visible label */
  async selectDentistContaining(text) {
    const value = await this.page
      .locator("#dentistId option", { hasText: text })
      .getAttribute("value");
    await this.page.selectOption("#dentistId", value ?? "");
  }

  /**
   * Needs patient, treatment and dentist first. The free times are awaited
   * because their arrival clears a typed time that is not among them.
   *
   * @param {{ date: string, time: string, description: string }} slot
   */
  async fillSlot({ date, time, description }) {
    await this.page.fill("#appointmentDate", date);
    await expect(this.freeTimes()).toBeVisible();
    await this.page.fill("#appointmentTime", time);
    await this.page.fill("#description", description);
  }

  async submit() {
    // Scoped to the booking form: an authenticated navbar also renders a
    // `button[type="submit"]` (the logout form in +layout.svelte's user
    // dropdown), which an unscoped selector matches ambiguously.
    await this.page.click('form.auth-form button[type="submit"]');
  }

  errorMessage() {
    return this.page.locator(".alert-danger");
  }
}
