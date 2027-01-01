import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/svelte";
import * as api from "#lib/api.js";
import { load } from "./+page.server.js";
import Page from "./+page.svelte";
import { load as loadPatient } from "./patients/[id]/+page.server.js";
import PatientPage from "./patients/[id]/+page.svelte";
import { createMockEvent } from "../../test/mockFactory.js";

vi.mock("#lib/api.js", async (importOriginal) => {
  const actual = /** @type {typeof import('#lib/api.js')} */ (
    await importOriginal()
  );
  return { ...actual, apiFetch: vi.fn() };
});
vi.mock("$app/state", () => ({
  page: { url: new URL("http://localhost/reception/patients/7") },
}));

const TODAY = "2031-03-04"; // Tuesday

/** @param {string} path @param {string} [role] @param {string} [id] */
const eventFor = (path, role = "RECEPTIONIST", id = "7") =>
  /** @type {any} */ (
    createMockEvent({
      url: new URL(`http://localhost${path}`),
      params: { id },
      locals: role ? { user: { id: 5, role }, authToken: "tok" } : {},
    })
  );

const ITEM = {
  id: 1,
  time: "10:15",
  durationMinutes: 45,
  treatmentName: "Limpieza",
  status: "SCHEDULED",
  dentistFirstName: "Eva",
  dentistLastName: "Ruiz",
  patientFirstName: "Ana",
  patientLastName: "Paz",
};
const ANSWER = {
  firstName: "Ana",
  lastName: "Paz",
  maskedCardIdentity: "****1222",
  identifiedUntil: "10:30",
  secondsLeft: 1800,
  appointments: [{ ...ITEM, date: "2031-03-06" }],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T13:00:00Z`));
});
afterEach(() => {
  vi.useRealTimers();
});

describe.each([
  ["agenda", load, "/reception"],
  ["patient", loadPatient, "/reception/patients/7"],
])("Guard of the %s page", (_name, run, path) => {
  it.each(["RECEPTIONIST", "ADMIN"])("opens for %s", async (role) => {
    vi.mocked(api.apiFetch).mockResolvedValue(ANSWER);
    await run(eventFor(path, role));
    expect(api.apiFetch).toHaveBeenCalledTimes(1);
  });

  it.each(["DENTIST", "PATIENT", "OTHER"])(
    "answers 403 to %s before any backend call",
    async (role) => {
      await expect(run(eventFor(path, role))).rejects.toMatchObject({
        status: 403,
      });
      expect(api.apiFetch).not.toHaveBeenCalled();
    },
  );

  it("sends a visitor to login", async () => {
    await expect(run(eventFor(path, ""))).rejects.toMatchObject({
      status: 303,
      location: `/login?redirectTo=${encodeURIComponent(path)}`,
    });
  });
});

describe("Agenda", () => {
  const show = (/** @type {any} */ data) =>
    render(Page, { props: { data: { today: TODAY, date: TODAY, ...data } } });

  it("asks for today, or for the future day in the address", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue({ appointments: [ITEM] });
    expect(await load(eventFor("/reception"))).toEqual({
      today: TODAY,
      date: TODAY,
      appointments: [ITEM],
    });
    await load(eventFor("/reception?date=2031-03-07"));
    expect(vi.mocked(api.apiFetch).mock.calls.map(([path]) => path)).toEqual([
      "/api/reception/agenda?date=2031-03-04",
      "/api/reception/agenda?date=2031-03-07",
    ]);
  });

  it.each(["2031-03-03", "2031-03-04", "2031-02-30", "x&a=1", ""])(
    "opens today instead of %s",
    async (date) => {
      await expect(
        load(eventFor(`/reception?date=${encodeURIComponent(date)}`)),
      ).rejects.toMatchObject({ status: 303, location: "/reception" });
      expect(api.apiFetch).not.toHaveBeenCalled();
    },
  );

  it("lists who comes, for what and with whom, naming only unusual states", () => {
    show({ appointments: [ITEM, { ...ITEM, id: 2, status: "IN_PROGRESS" }] });
    const [first, second] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent("10:15–11:00");
    expect(first).toHaveTextContent("Ana Paz");
    expect(first).toHaveTextContent("Limpieza con Dr/a. Eva Ruiz");
    expect(first).not.toHaveTextContent("Programado");
    expect(second).toHaveTextContent("En curso");
  });

  it("moves between weekdays and never offers a past one", () => {
    const { unmount } = show({ appointments: [] });
    const hrefs = () =>
      screen
        .getByRole("navigation", { name: "Cambiar de día" })
        .querySelectorAll("a");
    expect([...hrefs()].map((a) => a.getAttribute("href"))).toEqual([
      "/reception?date=2031-03-05",
    ]);
    unmount();
    show({ date: "2031-03-10", appointments: [] });
    expect([...hrefs()].map((a) => a.getAttribute("href"))).toEqual([
      "/reception?date=2031-03-07",
      "/reception",
      "/reception?date=2031-03-11",
    ]);
  });

  it.each([
    ["a failure", () => Promise.reject(new Error("x"))],
    ["an unexpected body", () => Promise.resolve({})],
  ])("never shows %s as a free day", async (_name, answer) => {
    vi.mocked(api.apiFetch).mockImplementation(answer);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    show(await load(eventFor("/reception")));
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toBe("Reception agenda load failed");
    expect(Object.keys(log.mock.calls[0][1])).toEqual([
      "status",
      "kind",
      "name",
    ]);
    log.mockRestore();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No pudimos cargar la agenda",
    );
    expect(screen.queryByText(/No hay turnos/)).not.toBeInTheDocument();
  });
});

describe("Upcoming appointments of a patient", () => {
  const open = async () =>
    render(PatientPage, {
      props: {
        data: /** @type {any} */ (
          await loadPatient(eventFor("/reception/patients/7"))
        ),
      },
    });

  it("shows them until the identification expires on the open page", async () => {
    vi.mocked(api.apiFetch).mockResolvedValue(ANSWER);
    await open();
    expect(api.apiFetch).toHaveBeenCalledWith(
      "/api/reception/patients/7/appointments",
      expect.anything(),
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Ana Paz",
    );
    expect(screen.getByRole("listitem")).toHaveTextContent("10:15–11:00");

    await vi.advanceTimersByTimeAsync(1_800_001);
    expect(screen.queryByText("Ana Paz")).not.toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
    expect(
      screen.getByText("La confirmación de identidad venció"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Confirmar identidad" }),
    ).toHaveAttribute("href", "/reception/patients/identify");
  });

  it("asks to identify when the server has no live identification", async () => {
    vi.mocked(api.apiFetch).mockRejectedValue({ status: 403 });
    await open();
    expect(
      screen.getByText("Falta confirmar la identidad"),
    ).toBeInTheDocument();
  });

  it("tells a failed load apart from a patient without appointments", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(api.apiFetch).mockRejectedValueOnce({ status: 500 });
    const { unmount } = await open();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar");
    expect(log).toHaveBeenCalledWith("Reception patient load failed", {
      status: 500,
      kind: undefined,
      name: undefined,
    });
    log.mockRestore();
    unmount();
    vi.mocked(api.apiFetch).mockResolvedValue({ ...ANSWER, appointments: [] });
    await open();
    expect(screen.getByText("No tiene próximos turnos")).toBeInTheDocument();
  });

  it("answers 404 to an address that is not a patient", async () => {
    await expect(
      loadPatient(eventFor("/reception/patients/abc", "ADMIN", "abc")),
    ).rejects.toMatchObject({ status: 404 });
    expect(api.apiFetch).not.toHaveBeenCalled();
  });
});
