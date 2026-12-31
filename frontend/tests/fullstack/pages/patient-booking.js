// Page object for the patient's "Pedir turno" (/appointments/add as PATIENT).
export class PatientBookingPage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    this.page = page;
  }

  /** @param {string} name — visible name of the treatment */
  treatment(name) {
    return this.page.locator('.patient-choice:has(input[name="treatmentId"])', {
      hasText: name,
    });
  }

  /** @param {string} name */
  dentist(name) {
    return this.page.locator('.patient-choice:has(input[name="dentistId"])', {
      hasText: name,
    });
  }

  /** @param {string} start `HH:mm` */
  time(start) {
    return this.page.locator(`input[name="timeChoice"][value="${start}"]`);
  }

  /** @param {string} date ISO day, taken from the chips or the free date input */
  async chooseDay(date) {
    const chip = this.page.locator(`input[name="dayChoice"][value="${date}"]`);
    if ((await chip.count()) > 0) await chip.check();
    else await this.page.fill("#other-date", date);
  }

  /**
   * Treatment first, then who performs it, then the day.
   *
   * @param {{ treatment: string, dentist: string, date: string }} choice
   */
  async choose({ treatment, dentist, date }) {
    await this.treatment(treatment).click();
    await this.dentist(dentist).click();
    await this.chooseDay(date);
  }

  confirmButton() {
    return this.page.getByRole("button", { name: "Confirmar turno" });
  }
}
