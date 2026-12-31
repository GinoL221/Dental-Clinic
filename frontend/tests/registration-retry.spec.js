import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { once } from "node:events";
import { RegisterPage } from "./fullstack/pages/register.js";

// Exercise the real enhanced SvelteKit action. Browser routes cannot intercept
// the BFF's server-side calls. Keep this mock local to this Playwright worker.
test.use({ trace: "off", screenshot: "off", video: "off" });
let mode = "normal";
let writes = 0;
const patient = { role: "PATIENT", email: "patient@example.invalid" };
const appointment = {
  id: 1,
  patientId: 10,
  dentistId: 20,
  date: "2030-07-08",
  time: "10:00",
  status: "SCHEDULED",
  description: "uno\ndos",
};
/** @type {string[]} */
const savedReasons = [];
const backend = createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.url === "/api/auth/demo-config") {
    if (mode === "offline") res.statusCode = 503;
    res.end(
      JSON.stringify({
        demoMode: mode === "demo",
        demoResetEnabled: false,
        appointmentReasons: [],
      }),
    );
  } else if (req.url === "/api/auth/register/demo" && req.method === "POST") {
    writes++;
    res.end(
      JSON.stringify({
        ...patient,
        token: "mock-only",
        password: "Generated123",
      }),
    );
  } else if (
    req.url === "/api/auth/me" &&
    req.headers.authorization === "Bearer mock-only"
  ) {
    res.end(JSON.stringify(patient));
  } else if (
    req.url === "/api/auth/me" &&
    req.headers.authorization === "Bearer mock-admin"
  ) {
    res.end(JSON.stringify({ role: "ADMIN", id: 3 }));
  } else if (req.url === "/api/appointments") {
    res.end(JSON.stringify([appointment]));
  } else if (req.url === "/api/patients" || req.url === "/api/dentists") {
    res.end(
      JSON.stringify([
        {
          id: req.url === "/api/patients" ? 10 : 20,
          firstName: "Ana",
          lastName: "Paz",
        },
      ]),
    );
  } else if (req.url === "/api/appointments/1" && req.method === "PUT") {
    let body = "";
    for await (const chunk of req) body += chunk;
    savedReasons.push(JSON.parse(body).description);
    res.statusCode = 409;
    res.end(JSON.stringify({ message: "Horario ocupado" }));
  } else if (req.url === "/api/appointments/1") {
    res.end(JSON.stringify(appointment));
  } else {
    if (req.method === "POST") writes++;
    res.statusCode = 404;
    res.end("{}");
  }
});
const site = createServer();
/** @param {import('node:http').Server} server */
async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing port");
  return `http://127.0.0.1:${address.port}`;
}
let origin = "";
const originalBackend = process.env.BACKEND_URL;
const originalOrigin = process.env.ORIGIN;
test.beforeAll(async () => {
  process.env.BACKEND_URL = await listen(backend);
  origin = await listen(site);
  process.env.ORIGIN = origin;
  const entry = new URL("../build/handler.js", import.meta.url);
  const { handler } = await import(entry.href);
  site.on("request", handler);
});
test.afterAll(async () => {
  site.close();
  backend.close();
  if (originalOrigin === undefined) delete process.env.ORIGIN;
  else process.env.ORIGIN = originalOrigin;
  if (originalBackend === undefined) delete process.env.BACKEND_URL;
  else process.env.BACKEND_URL = originalBackend;
});
test.beforeEach(() => {
  writes = 0;
});

test("a failed enhanced edit preserves the legacy reason for a retry", async ({
  page,
}) => {
  mode = "demo";
  savedReasons.length = 0;
  await page
    .context()
    .addCookies([
      { name: "authToken", value: "mock-admin", url: origin, httpOnly: true },
    ]);
  await page.goto(`${origin}/appointments`);
  await page.locator('html[data-hydrated="true"]').waitFor();
  await page.locator('a[href="/appointments/edit/1"]:visible').first().click();
  const reason = page.locator("select#description");
  await expect(reason).toHaveValue(appointment.description);
  const submit = page.locator('form.auth-form button[type="submit"]');
  await submit.click();
  await expect(page.getByText(/Horario ocupado/)).toBeVisible();
  await expect(reason).toHaveValue(appointment.description);
  await submit.click();
  await expect
    .poll(() => savedReasons)
    .toEqual([appointment.description, appointment.description]);
});

test("a configuration outage keeps the normal draft without registering", async ({
  page,
}) => {
  mode = "normal";
  await page.goto(`${origin}/users/register`);
  await page.locator('html[data-hydrated="true"]').waitFor();
  const register = new RegisterPage(page);
  const draft = {
    firstName: "Ana",
    lastName: "Paz",
    email: "ana@example.invalid",
    cardIdentity: "41234567",
    phone: "11 1234-5678",
    street: "Calle Falsa",
    number: "123",
    location: "Ciudad",
    province: "Córdoba",
  };
  await register.fill({
    ...draft,
    password: "Secret123",
    confirmPassword: "Secret123",
  });
  mode = "offline";
  await register.submit();
  await expect(page.getByText(/no enviamos tus datos/)).toBeVisible();
  for (const [field, value] of Object.entries(draft))
    await expect(page.locator(`#${field}`)).toHaveValue(value);
  expect(writes).toBe(0);
});

test("enhanced demo signup keeps credentials until the patient continues", async ({
  page,
}) => {
  mode = "demo";
  await page.goto(`${origin}/users/register`);
  await page.locator('html[data-hydrated="true"]').waitFor();
  await page
    .getByRole("button", { name: "Crear cuenta de prueba" })
    .press("Enter");
  await expect(
    page.getByRole("heading", { name: "Ya iniciaste sesión" }),
  ).toBeFocused();
  await expect(page.locator("#demo-email")).toHaveValue(patient.email);
  await expect(page.locator("#demo-password")).toHaveValue("Generated123");
  await page.getByRole("link", { name: "Continuar" }).click();
  await expect(page).toHaveURL(`${origin}/`);
  await expect(page.locator('form[action="/users/logout"]')).toHaveCount(1);
  await expect(page.locator("#demo-password")).toHaveCount(0);
  expect(writes).toBe(1);
});

test("a lost action response warns without automatically retrying", async ({
  page,
}) => {
  mode = "demo";
  await page.goto(`${origin}/users/register`);
  await page.locator('html[data-hydrated="true"]').waitFor();
  await page.route("**/users/register", async (route) => {
    await route.fetch();
    await route.abort();
  });
  const submit = page.getByRole("button", { name: "Crear cuenta de prueba" });
  await submit.click();
  await expect(page.getByText(/No pudimos confirmar si se creó/)).toBeVisible();
  await expect(submit).toBeEnabled();
  await expect(page.locator("#demo-password")).toHaveCount(0);
  expect(writes).toBe(1);
});
