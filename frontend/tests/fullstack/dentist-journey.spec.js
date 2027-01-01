import {
  test,
  expect,
  backendUrl,
  readAuthToken,
  bookableTreatment,
  DIRECT_TREATMENT,
} from "./fixtures/e2e.js";
import {
  addClinicDays,
  getClinicTodayIso,
  isClinicWeekend,
} from "../../src/lib/utils/clinicClock.js";

/**
 * Picks a free weekday starting at `startDate` so tests never collide with
 * seeded appointments or fail when executed on weekends.
 * @param {string} startDate
 * @param {Array<{ date: string; time: string; status: string; durationMinutes: number }>} existing
 */
function findFreeWeekdayDate(startDate, existing) {
  /** @param {string} time */
  const minutes = (time) => Number(time.slice(0, 2)) * 60 + +time.slice(3);
  // Two 45-minute appointments, from 16:00 to 17:30.
  const from = minutes("16:00");
  const to = minutes("17:30");
  let cursor = startDate;
  for (let i = 0; i < 40; i += 1) {
    if (!isClinicWeekend(cursor)) {
      const busy = existing.some(
        (a) =>
          a.date === cursor &&
          a.status !== "CANCELLED" &&
          minutes(a.time) < to &&
          minutes(a.time) + a.durationMinutes > from,
      );
      if (!busy) return cursor;
    }
    cursor = addClinicDays(cursor, 1);
  }
  throw new Error("Could not find a free weekday from 16:00 to 17:30");
}

test("DENTIST navigation is flat without Odontólogos and home/profile match Operate design", async ({
  dentistPage,
}) => {
  const token = await readAuthToken(dentistPage);
  expect(token).toBeTruthy();
  const meRes = await dentistPage.request.get(`${backendUrl()}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(meRes.ok()).toBe(true);
  const me = await meRes.json();

  await dentistPage.goto("/");
  await expect(dentistPage.locator("h1")).toHaveText("Jornada de hoy");

  const nav = dentistPage.locator('nav[aria-label="Principal"]');
  await expect(nav.getByRole("link", { name: "Hoy" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Agenda" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Pacientes" })).toBeVisible();
  await expect(
    nav.getByRole("link", { name: "Programar turno" }),
  ).toBeVisible();
  await expect(nav.getByRole("link", { name: "Odontólogos" })).toHaveCount(0);
  await expect(nav.getByRole("button", { name: "Turnos" })).toHaveCount(0);

  await dentistPage.goto(`/dentists/edit/${me.id}`);
  await expect(dentistPage.locator("h1")).toHaveText("Mi perfil");
  const backLink = dentistPage.getByRole("link", { name: /Volver a hoy/i });
  await expect(backLink).toHaveAttribute("href", "/");
});

test("DENTIST /appointments enforces single IN_PROGRESS (409 warning), 1-click transitions, and dialog cancel without Odontólogo/Eliminar", async ({
  dentistPage,
  adminPage,
}) => {
  const token = await readAuthToken(dentistPage);
  expect(token).toBeTruthy();
  const headers = { Authorization: `Bearer ${token}` };
  const adminToken = await readAuthToken(adminPage);
  const adminHeaders = adminToken
    ? { Authorization: `Bearer ${adminToken}` }
    : null;

  const [meRes, patientsRes, listRes] = await Promise.all([
    dentistPage.request.get(`${backendUrl()}/api/auth/me`, { headers }),
    dentistPage.request.get(`${backendUrl()}/api/patients`, { headers }),
    dentistPage.request.get(`${backendUrl()}/api/appointments`, { headers }),
  ]);
  expect(meRes.ok() && patientsRes.ok() && listRes.ok()).toBe(true);
  const me = await meRes.json();
  const patients = await patientsRes.json();
  const existing = await listRes.json();
  const patient = patients[0];
  expect(patient?.id).toBeTruthy();

  const targetDate = findFreeWeekdayDate(
    addClinicDays(getClinicTodayIso(), 1),
    existing,
  );

  /** @type {number[]} */
  const createdIds = [];
  const { id: treatmentId } = await bookableTreatment(
    dentistPage,
    DIRECT_TREATMENT,
  );

  try {
    // Ensure no pre-existing IN_PROGRESS turn interferes with the single-IN_PROGRESS test.
    for (const appt of existing) {
      if (appt.status === "IN_PROGRESS") {
        await dentistPage.request.patch(
          `${backendUrl()}/api/appointments/${appt.id}/status`,
          { headers, data: { status: "COMPLETED" } },
        );
      }
    }

    const createOne = async (
      /** @type {string} */ time,
      /** @type {string} */ desc,
    ) => {
      const res = await dentistPage.request.post(
        `${backendUrl()}/api/appointments`,
        {
          headers,
          data: {
            patientId: patient.id,
            dentistId: me.id,
            treatmentId,
            date: targetDate,
            time,
            description: desc,
          },
        },
      );
      expect(res.status()).toBe(201);
      const created = await res.json();
      createdIds.push(created.id);
      return created;
    };

    const first = await createOne("16:00", "Prueba odontólogo turno 1");
    const second = await createOne("16:45", "Prueba odontólogo turno 2");

    await dentistPage.goto("/appointments");
    await expect(dentistPage.locator("h1")).toHaveText("Agenda");

    // 6-column table without Odontólogo or Eliminar.
    const thTexts = (
      await dentistPage
        .locator(".dentist-data-table thead th")
        .allTextContents()
    ).map((s) => s.trim());
    expect(thTexts).toEqual([
      "Fecha",
      "Hora",
      "Paciente",
      "Motivo",
      "Estado",
      "Acciones",
    ]);
    await expect(dentistPage.locator('button[title="Eliminar"]')).toHaveCount(
      0,
    );

    await dentistPage.fill("#agenda-search", "Prueba odontólogo turno");
    const rows = dentistPage.locator(".dentist-data-table tbody tr");
    await expect(rows).toHaveCount(2);

    const rowFirst = rows.filter({ hasText: "Prueba odontólogo turno 1" });
    const rowSecond = rows.filter({ hasText: "Prueba odontólogo turno 2" });

    await expect(rowFirst).toContainText("16:00–16:45");
    await expect(rowSecond).toContainText("16:45–17:30");
    await expect(rowFirst).toContainText(DIRECT_TREATMENT);

    // Start first appointment -> becomes IN_PROGRESS, second's Iniciar demotes to outline.
    await rowFirst.getByRole("button", { name: /Iniciar/i }).click();
    await expect(
      dentistPage.locator('.alert-success[role="status"]'),
    ).toContainText("Turno iniciado. Ya figura en curso.");
    await expect(rowFirst.locator(".dentist-chip")).toContainText("En curso");

    const secondStartBtn = rowSecond.getByRole("button", { name: /Iniciar/i });
    await expect(secondStartBtn).toHaveClass(/btn-outline-primary/);

    // Attempt starting second appointment -> backend 409 surfaced as Level-2 warning.
    await secondStartBtn.click();
    await expect(
      dentistPage.locator('.alert-warning[role="alert"]'),
    ).toContainText("ya tiene un turno en curso");

    // Complete first appointment -> becomes COMPLETED.
    await rowFirst.getByRole("button", { name: /Completar/i }).click();
    await expect(
      dentistPage.locator('.alert-success[role="status"]'),
    ).toContainText("Turno marcado como completado.");
    await expect(rowFirst.locator(".dentist-chip")).toContainText("Completado");

    // Cancel second appointment via native <dialog>.
    await rowSecond.getByRole("button", { name: /Cancelar/i }).click();
    const dialog = dentistPage.locator("dialog.dentist-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Sí, cancelar" }).click();
    await expect(dialog).toBeHidden();
    await expect(
      dentistPage.locator('.alert-success[role="status"]'),
    ).toContainText("Turno cancelado. El horario quedó libre.");
    await expect(rowSecond.locator(".dentist-chip")).toContainText("Cancelado");

    // Verify backend persisted both terminal states.
    const [check1, check2] = await Promise.all([
      dentistPage.request.get(`${backendUrl()}/api/appointments/${first.id}`, {
        headers,
      }),
      dentistPage.request.get(`${backendUrl()}/api/appointments/${second.id}`, {
        headers,
      }),
    ]);
    expect((await check1.json()).status).toBe("COMPLETED");
    expect((await check2.json()).status).toBe("CANCELLED");
  } finally {
    if (adminHeaders) {
      for (const id of createdIds) {
        await adminPage.request
          .delete(`${backendUrl()}/api/appointments/${id}`, {
            headers: adminHeaders,
          })
          .catch(() => {});
      }
    }
  }
});

test("DENTIST /patients renders 4 read-only columns without Acciones and stays overflow-free at 768px and 320px", async ({
  dentistPage,
}) => {
  await dentistPage.goto("/patients");
  await expect(dentistPage.locator("h1")).toHaveText("Pacientes");

  const thTexts = (
    await dentistPage.locator(".dentist-data-table thead th").allTextContents()
  ).map((s) => s.trim());
  expect(thTexts).toEqual(["DNI", "Nombre completo", "Email", "Admisión"]);

  for (const vp of [
    { width: 768, height: 1024 },
    { width: 320, height: 568 },
  ]) {
    await dentistPage.setViewportSize(vp);
    const noOverflow = await dentistPage.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    );
    expect(noOverflow).toBe(true);
  }
});
