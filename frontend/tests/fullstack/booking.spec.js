// Full-stack booking journey (task 3.3). Reuses the admin session created by
// auth.setup.js (adminPage fixture) — auth.spec.js already proves login
// itself. Creates via the real UI form, then proves persistence two ways: the
// rendered /appointments row, and an authenticated GET /api/appointments/{id}
// lookup — a heading alone is never accepted as proof (design.md).
import {
  test,
  expect,
  bookingDate,
  toIsoDate,
  bookableTime,
  backendUrl,
  readAuthToken,
  bookableTreatment,
  DIRECT_TREATMENT,
} from "./fixtures/e2e.js";
import { BookingPage } from "./pages/booking.js";
import { AppointmentsPage } from "./pages/appointments.js";

/**
 * Deletes only the appointment carrying this run's unique description. The
 * lookup goes through the API so it works even if the test failed before
 * reading the row's id.
 * @param {import('@playwright/test').Page} page
 * @param {string} description
 */
async function deleteBooking(page, description) {
  const headers = { Authorization: `Bearer ${await readAuthToken(page)}` };
  const listed = await page.request.get(`${backendUrl()}/api/appointments`, {
    headers,
  });
  expect(listed.status()).toBe(200);
  for (const appointment of await listed.json()) {
    if (appointment.description !== description) continue;
    const deleted = await page.request.delete(
      `${backendUrl()}/api/appointments/${appointment.id}`,
      { headers },
    );
    expect(deleted.status()).toBe(204);
  }
}

test("UI booking proves persistence and rendering, not just a heading", async ({
  adminPage,
}, testInfo) => {
  // This project's own slot (on the seeded appointment's date for a first run),
  // and a unique description so this run's row is unambiguous.
  const date = toIsoDate(bookingDate(testInfo));
  const time = bookableTime("ui-booking", testInfo.project.name);
  const description = `E2E booking journey ${Date.now()}`;

  const booking = new BookingPage(adminPage);
  await booking.goto();
  await booking.selectPatientContaining("E2E Patient");
  await booking.selectTreatmentContaining(DIRECT_TREATMENT);
  await booking.selectDentistContaining("E2E Dentist");
  await booking.fillSlot({ date, time, description });
  try {
    await booking.submit();
    await expect(adminPage).toHaveURL(/\/appointments$/);

    const appointments = new AppointmentsPage(adminPage);
    const row = await appointments.readRow(description);
    const expectedDisplayDate = date.split("-").reverse().join("/");
    expect(row.id, "edit link must expose a numeric id").not.toBeNull();
    expect(row.date).toBe(expectedDisplayDate);
    expect(row.time).toBe(time);
    expect(row.description).toBe(description);

    const token = await readAuthToken(adminPage);
    const response = await adminPage.request.get(
      `${backendUrl()}/api/appointments/${row.id}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    expect(response.status()).toBe(200);

    const persisted = await response.json();
    expect(persisted.id).toBe(row.id);
    expect(persisted.date).toBe(date);
    expect(persisted.time).toBe(time);
    const treatment = await bookableTreatment(adminPage, DIRECT_TREATMENT);
    expect(persisted.treatmentId).toBe(treatment.id);
    expect(persisted.treatmentName).toBe(DIRECT_TREATMENT);
    expect(persisted.durationMinutes).toBe(45);
    expect(persisted.description).toBe(description);
    expect(persisted.status).toBe("SCHEDULED");
  } finally {
    // /appointments shows 10 rows, so repeats must not leave bookings behind.
    // A soft failure reports a broken cleanup without replacing the test error.
    await deleteBooking(adminPage, description).catch((error) =>
      expect.soft(error, "cleanup of this test's booking").toBeUndefined(),
    );
  }
});
