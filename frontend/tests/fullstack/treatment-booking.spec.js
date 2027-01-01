// Stage 2B journeys: treatments with their own durations in the shared agenda,
// proved through the interface and the API. The file name ends in
// "booking.spec.js" so the Firefox project runs it too. Every run books on its
// own weekday and removes what it created.
import {
  test,
  expect,
  backendUrl,
  authHeaders,
  bookableTreatment,
  appointmentsDescribed,
  deleteAppointments,
  expectNoA11yViolations,
  scenarioDate,
  toIsoDate,
  DIRECT_TREATMENT,
  INDICATED_TREATMENT,
} from "./fixtures/e2e.js";
import { BookingPage } from "./pages/booking.js";
import { PatientBookingPage } from "./pages/patient-booking.js";

const DENTIST = "E2E Dentist";
const SPECIALTY = "E2E Especialidad";

/** @param {string} label */
const unique = (label) =>
  `E2E ${label} ${Date.now()}${Math.floor(Math.random() * 1000)}`;

/** @param {import('@playwright/test').Page} page */
async function me(page) {
  const response = await page.request.get(`${backendUrl()}/api/auth/me`, {
    headers: await authHeaders(page),
  });
  expect(response.status()).toBe(200);
  return response.json();
}

/**
 * Every treatment, as administration sees the catalogue.
 *
 * @param {import('@playwright/test').Page} adminPage
 * @param {string} name
 */
async function catalogued(adminPage, name) {
  const response = await adminPage.request.get(
    `${backendUrl()}/api/treatments`,
    { headers: await authHeaders(adminPage) },
  );
  expect(response.status()).toBe(200);
  return (await response.json()).find(
    (/** @type {any} */ t) => t.name === name,
  );
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {Record<string, unknown>} data
 */
async function book(page, data) {
  return page.request.post(`${backendUrl()}/api/appointments`, {
    headers: await authHeaders(page),
    data,
  });
}

/**
 * Reports a broken cleanup without replacing the test's own failure.
 *
 * @param {() => Promise<unknown>} step
 */
async function cleanUp(step) {
  await step().catch((error) =>
    expect.soft(error, "cleanup of this scenario").toBeUndefined(),
  );
}

test("a patient books a direct treatment and sees it with its range", async ({
  adminPage,
  nonAdminPage,
}, testInfo) => {
  const date = toIsoDate(scenarioDate(testInfo, "direct"));
  const description = unique("direct");
  const booking = new PatientBookingPage(nonAdminPage);

  try {
    await nonAdminPage.goto("/appointments/add");
    // The one that needs an indication is not offered to a patient.
    await expect(booking.treatment(DIRECT_TREATMENT)).toBeVisible();
    await expect(booking.treatment(INDICATED_TREATMENT)).toHaveCount(0);

    await booking.choose({
      treatment: DIRECT_TREATMENT,
      dentist: DENTIST,
      date,
    });
    // A quarter-hour start, with the 45 minutes it takes.
    await expect(
      nonAdminPage.locator(".patient-choice:has(input[value='11:15'])"),
    ).toHaveText("11:15–12:00");
    await booking.time("11:15").check();
    await nonAdminPage.fill("#description", description);
    await booking.confirmButton().click();

    const done = nonAdminPage.locator(".patient-done");
    await expect(done).toContainText(DIRECT_TREATMENT);
    await expect(done).toContainText("11:15–12:00");

    await done.getByRole("link", { name: "Ver mis turnos" }).click();
    const ticket = nonAdminPage.locator(".patient-ticket", {
      hasText: description,
    });
    await expect(ticket).toContainText(DIRECT_TREATMENT);
    await expect(ticket).toContainText("11:15–12:00");

    const treatment = await bookableTreatment(nonAdminPage, DIRECT_TREATMENT);
    const [saved, ...others] = await appointmentsDescribed(
      nonAdminPage,
      description,
    );
    expect(others).toHaveLength(0);
    expect(saved).toMatchObject({
      date,
      time: "11:15",
      treatmentId: treatment.id,
      treatmentName: DIRECT_TREATMENT,
      durationMinutes: 45,
    });

    const indicated = await catalogued(adminPage, INDICATED_TREATMENT);
    const refused = await book(nonAdminPage, {
      patientId: saved.patientId,
      dentistId: saved.dentistId,
      treatmentId: indicated.id,
      durationMinutes: 60,
      date,
      time: "15:00",
      description,
    });
    expect(refused.status()).toBe(409);
    expect((await refused.json()).message).toContain(
      "Esta prestación necesita una indicación",
    );
  } finally {
    await cleanUp(() => deleteAppointments(adminPage, description));
  }
});

test("a dentist books a treatment with several durations choosing one", async ({
  adminPage,
  dentistPage,
  nonAdminPage,
}, testInfo) => {
  const date = toIsoDate(scenarioDate(testInfo, "several-durations"));
  const description = unique("several durations");
  const booking = new BookingPage(dentistPage);

  try {
    await booking.goto();
    await booking.selectPatientContaining("E2E Patient");
    await booking.selectTreatmentContaining(INDICATED_TREATMENT);
    await dentistPage
      .locator('input[name="durationChoice"][value="90"]')
      .check();
    await dentistPage.fill("#appointmentDate", date);
    await booking
      .freeTimes()
      .getByRole("button", { name: "14:15–15:45", exact: true })
      .click();
    await expect(dentistPage.locator("#appointmentTime")).toHaveValue("14:15");
    await dentistPage.fill("#description", description);
    await booking.submit();
    await expect(dentistPage).toHaveURL(/\/appointments$/);

    await dentistPage.fill("#agenda-search", description);
    const row = dentistPage.locator(".dentist-data-table tbody tr", {
      hasText: description,
    });
    await expect(row).toContainText("14:15–15:45");
    await expect(row).toContainText(INDICATED_TREATMENT);

    const [saved, ...others] = await appointmentsDescribed(
      dentistPage,
      description,
    );
    expect(others).toHaveLength(0);
    expect(saved).toMatchObject({
      date,
      time: "14:15",
      treatmentName: INDICATED_TREATMENT,
      durationMinutes: 90,
    });

    const patient = await me(nonAdminPage);
    const withoutDuration = await book(dentistPage, {
      patientId: patient.id,
      dentistId: saved.dentistId,
      treatmentId: saved.treatmentId,
      date,
      time: "08:00",
      description,
    });
    expect(withoutDuration.status()).toBe(400);
    expect(await withoutDuration.text()).toContain(
      "Elegí una duración para la prestación.",
    );
  } finally {
    await cleanUp(() => deleteAppointments(adminPage, description));
  }
});

test("administration moves an appointment that keeps its treatment and duration after the treatment is deactivated", async ({
  adminPage,
  dentistPage,
  nonAdminPage,
}, testInfo) => {
  const date = toIsoDate(scenarioDate(testInfo, "move"));
  const description = unique("move");
  const treatment = await catalogued(adminPage, INDICATED_TREATMENT);
  const restored = {
    name: treatment.name,
    durations: treatment.durations,
    directBooking: treatment.directBooking,
    active: true,
  };

  try {
    const dentist = await me(dentistPage);
    const patient = await me(nonAdminPage);
    const reservation = {
      patientId: patient.id,
      dentistId: dentist.id,
      treatmentId: treatment.id,
      durationMinutes: 60,
      date,
      time: "09:00",
      description,
    };

    // Administration can move these appointments, not create them.
    const notForAdmin = await book(adminPage, reservation);
    expect(notForAdmin.status()).toBe(409);
    const created = await book(dentistPage, reservation);
    expect(created.status()).toBe(201);
    const { id } = await created.json();

    await adminPage.goto(`/treatments/edit/${treatment.id}`);
    await adminPage.getByLabel("Prestación activa").uncheck();
    await adminPage.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(adminPage.getByText("Cambios guardados.")).toBeVisible();

    const gone = await book(dentistPage, { ...reservation, time: "15:00" });
    expect(gone.status()).toBe(409);
    expect((await gone.json()).message).toContain(
      "La prestación está desactivada",
    );

    const booking = new BookingPage(adminPage);
    await adminPage.goto(`/appointments/edit/${id}`);
    await expect(adminPage.locator("#treatmentId option:checked")).toHaveText(
      `${INDICATED_TREATMENT} (60 min), la actual`,
    );
    await booking
      .freeTimes()
      .getByRole("button", { name: "11:30–12:30", exact: true })
      .click();
    await adminPage.getByRole("button", { name: "Actualizar Turno" }).click();
    await expect(adminPage).toHaveURL(/\/appointments$/);

    const row = adminPage.locator("table tbody tr", { hasText: description });
    await expect(row).toContainText("11:30–12:30");
    await expect(row).toContainText(INDICATED_TREATMENT);
    const [moved] = await appointmentsDescribed(adminPage, description);
    expect(moved).toMatchObject({
      id,
      date,
      time: "11:30",
      treatmentId: treatment.id,
      treatmentName: INDICATED_TREATMENT,
      durationMinutes: 60,
    });
  } finally {
    await cleanUp(async () => {
      const response = await adminPage.request.put(
        `${backendUrl()}/api/treatments/${treatment.id}`,
        { headers: await authHeaders(adminPage), data: restored },
      );
      expect(response.status()).toBe(200);
    });
    await cleanUp(() => deleteAppointments(adminPage, description));
  }
});

test("an overlap by interval with a different start is refused and explained", async ({
  adminPage,
  dentistPage,
  nonAdminPage,
}, testInfo) => {
  const date = toIsoDate(scenarioDate(testInfo, "overlap"));
  const description = unique("overlap");
  const blocking = unique("overlap blocker");
  const booking = new PatientBookingPage(nonAdminPage);

  try {
    await nonAdminPage.goto("/appointments/add");
    await booking.choose({
      treatment: DIRECT_TREATMENT,
      dentist: DENTIST,
      date,
    });
    await booking.time("08:30").check();

    // Another session books 09:00 while 08:30 (until 09:15) is still chosen.
    const treatment = await bookableTreatment(dentistPage, DIRECT_TREATMENT);
    const dentist = await me(dentistPage);
    const patient = await me(nonAdminPage);
    const other = {
      patientId: patient.id,
      dentistId: dentist.id,
      treatmentId: treatment.id,
      date,
      time: "09:00",
      description: blocking,
    };
    expect((await book(dentistPage, other)).status()).toBe(201);

    await nonAdminPage.fill("#description", description);
    await booking.confirmButton().click();

    const summary = nonAdminPage.locator("#form-alert");
    await expect(summary).toContainText(
      "El odontólogo ya tiene un turno en esa fecha y hora",
    );
    await expect(summary).toContainText(
      "La lista de horarios libres ya está actualizada.",
    );
    expect(await appointmentsDescribed(nonAdminPage, description)).toHaveLength(
      0,
    );

    // Every start whose 45 minutes would cross 09:00-09:45 is gone; the ones
    // that only touch it stay.
    for (const start of ["08:30", "08:45", "09:00", "09:15", "09:30"]) {
      await expect(booking.time(start), start).toHaveCount(0);
    }
    await expect(booking.time("09:45")).toHaveCount(1);

    const refused = await book(dentistPage, {
      ...other,
      time: "09:30",
      description,
    });
    expect(refused.status()).toBe(409);
    expect((await refused.json()).message).toContain(
      "El odontólogo ya tiene un turno",
    );

    await booking.time("08:15").check();
    await booking.confirmButton().click();
    await expect(nonAdminPage.locator(".patient-done")).toContainText(
      "08:15–09:00",
    );
  } finally {
    await cleanUp(() => deleteAppointments(adminPage, description));
    await cleanUp(() => deleteAppointments(adminPage, blocking));
  }
});

test("administration creates a treatment, enables a dentist and it can be booked", async ({
  adminPage,
  nonAdminPage,
}, testInfo) => {
  const date = toIsoDate(scenarioDate(testInfo, "catalogue"));
  const description = unique("catalogue");
  // Treatments are never deleted: a unique name, left deactivated afterwards.
  const name = unique("Alta");
  let treatmentId = 0;

  try {
    await adminPage.goto("/treatments/add");
    await adminPage.fill("#name", name);
    await adminPage.selectOption("#specialtyId", { label: SPECIALTY });
    await adminPage.locator('input[name="durations"][value="30"]').check();
    await adminPage.getByLabel("Admite reserva directa").check();
    await adminPage.getByRole("button", { name: "Crear prestación" }).click();
    await expect(adminPage).toHaveURL(/\/treatments\/edit\/\d+\?created=true$/);
    treatmentId = Number(new URL(adminPage.url()).pathname.split("/").pop());

    // Nobody performs it yet, so it is not offered.
    const booking = new PatientBookingPage(nonAdminPage);
    await nonAdminPage.goto("/appointments/add");
    await expect(booking.treatment(DIRECT_TREATMENT)).toBeVisible();
    await expect(booking.treatment(name)).toHaveCount(0);

    await adminPage
      .getByRole("button", { name: /^Habilitar a .*E2E Dentist/ })
      .click();
    await expect(adminPage.getByText("Odontólogo habilitado.")).toBeVisible();
    await expectNoA11yViolations(adminPage);

    await nonAdminPage.reload({ waitUntil: "networkidle" });
    await booking.choose({ treatment: name, dentist: DENTIST, date });
    await booking.time("12:00").check();
    await nonAdminPage.fill("#description", description);
    await booking.confirmButton().click();
    const done = nonAdminPage.locator(".patient-done");
    await expect(done).toContainText(name);
    await expect(done).toContainText("12:00–12:30");

    const [saved] = await appointmentsDescribed(nonAdminPage, description);
    expect(saved).toMatchObject({
      date,
      time: "12:00",
      treatmentId,
      treatmentName: name,
      durationMinutes: 30,
    });
  } finally {
    await cleanUp(() => deleteAppointments(adminPage, description));
    if (treatmentId) {
      await cleanUp(async () => {
        const headers = await authHeaders(adminPage);
        const treatment = await catalogued(adminPage, name);
        for (const dentist of treatment.dentists) {
          const removed = await adminPage.request.delete(
            `${backendUrl()}/api/treatments/${treatmentId}/dentists/${dentist.id}`,
            { headers },
          );
          expect(removed.status()).toBe(204);
        }
        const response = await adminPage.request.put(
          `${backendUrl()}/api/treatments/${treatmentId}`,
          {
            headers,
            data: {
              name,
              durations: [30],
              directBooking: true,
              active: false,
            },
          },
        );
        expect(response.status()).toBe(200);
      });
    }
  }
});
