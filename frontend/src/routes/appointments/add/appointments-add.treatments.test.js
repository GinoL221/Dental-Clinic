import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";

/** @type {((args: any) => any) | null} */
let submit = null;

vi.mock("$app/forms", () => ({
  enhance: (
    /** @type {HTMLFormElement} */ _form,
    /** @type {any} */ handler,
  ) => {
    submit = handler;
    return {};
  },
}));

import Page from "./+page.svelte";

const MARIA = { id: 2, firstName: "María", lastName: "González" };
const CARLOS = { id: 1, firstName: "Carlos", lastName: "Pérez" };
const TREATMENTS = [
  {
    id: 1,
    name: "Control",
    specialty: { id: 2, name: "Clínica" },
    durations: [30],
    dentists: [MARIA, CARLOS],
  },
  {
    id: 5,
    name: "Extracción",
    specialty: { id: 1, name: "Cirugía" },
    durations: [60, 90],
    dentists: [MARIA],
  },
  {
    id: 7,
    name: "Limpieza",
    specialty: { id: 2, name: "Clínica" },
    durations: [45],
    dentists: [CARLOS],
  },
];

/** @param {string} role @param {Record<string, any>} [overrides] */
function renderAs(role, overrides = {}) {
  return render(Page, {
    props: {
      data: /** @type {any} */ ({
        isPatient: role === "PATIENT",
        patients: [{ id: 4, firstName: "Ana", lastName: "Paz" }],
        dentists: [CARLOS, MARIA],
        user: { id: role === "DENTIST" ? 2 : 4, role },
        initialDentistId: role === "DENTIST" ? "2" : null,
        initialDate: "",
        treatments: TREATMENTS,
        treatmentsError: "",
        clinicNowIso: "2030-07-05T13:00:00.000Z",
        ...overrides,
      }),
      form: null,
    },
  });
}

const fetchMock = vi.fn();
/** @param {string[]} slots */
const free = (slots) => async () => new Response(JSON.stringify(slots));

beforeEach(() => {
  submit = null;
  fetchMock.mockReset().mockImplementation(free(["10:00", "10:15"]));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const lastUrl = () => fetchMock.mock.calls.at(-1)?.[0];

describe("Booking as a patient", () => {
  it("asks treatment, professional, day and time in that order", () => {
    renderAs("PATIENT");
    expect(
      screen
        .getAllByRole("group")
        .map((g) => g.querySelector("legend")?.textContent),
    ).toEqual(
      expect.arrayContaining([
        "Qué necesitás",
        "Con quién",
        "Qué día",
        "A qué hora",
      ]),
    );
    const legends = [...document.querySelectorAll("legend")].map((l) =>
      l.textContent?.trim(),
    );
    expect(legends.filter((l) => l !== "Duración")).toEqual([
      "Qué necesitás",
      "Con quién",
      "Qué día",
      "A qué hora",
    ]);
    expect(
      screen.getByRole("heading", { name: "Cirugía" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /Limpieza\s*45 min/ }),
    ).toBeInTheDocument();
    expect(document.body).toHaveTextContent(
      "Las prestaciones que requieren indicación las reserva el odontólogo.",
    );
  });

  it("offers the professionals of the treatment and keeps what stays valid", async () => {
    const user = userEvent.setup();
    const { container } = renderAs("PATIENT");
    await user.click(screen.getByRole("radio", { name: /Control/ }));
    await user.click(screen.getByRole("radio", { name: /González/ }));
    await user.click(
      /** @type {HTMLElement} */ (
        container.querySelector('input[name="dayChoice"]')
      ),
    );
    await user.click(await screen.findByRole("radio", { name: "10:00–10:30" }));
    expect(lastUrl()).toMatch(
      /^\/api\/appointments\/availability\?dentistId=2&date=2030-07-\d\d&treatmentId=1&durationMinutes=30$/,
    );

    // Limpieza is only Carlos's: the professional goes, the day stays.
    await user.click(screen.getByRole("radio", { name: /Limpieza/ }));
    expect(screen.queryByRole("radio", { name: /González/ })).toBeNull();
    expect(screen.getByRole("radio", { name: /Pérez/ })).not.toBeChecked();
    expect(
      container.querySelector('input[name="dayChoice"]:checked'),
    ).not.toBeNull();

    // With Carlos the same time is still free for 45 minutes.
    await user.click(screen.getByRole("radio", { name: /Pérez/ }));
    await screen.findByRole("radio", { name: "10:00–10:45" });
    expect(lastUrl()).toContain("treatmentId=7&durationMinutes=45");
  });

  it("drops a chosen time that the new duration no longer offers, and says so", async () => {
    const user = userEvent.setup();
    const { container } = renderAs("PATIENT", {
      initialDentistId: "1",
      initialDate: "2030-07-08",
    });
    await user.click(screen.getByRole("radio", { name: /Control/ }));
    await user.click(await screen.findByRole("radio", { name: "10:00–10:30" }));
    fetchMock.mockImplementation(free(["11:00"]));
    await user.click(screen.getByRole("radio", { name: /Limpieza/ }));
    await screen.findByRole("radio", { name: "11:00–11:45" });
    expect(
      container.querySelector('input[name="appointmentTime"]'),
    ).toHaveValue("");
    expect(container).toHaveTextContent(
      "El horario de las 10:00 ya no está libre",
    );
  });

  it("explains an empty catalogue without a form", () => {
    const { container } = renderAs("PATIENT", { treatments: [] });
    expect(container.querySelector("form")).toBeNull();
    expect(container).toHaveTextContent("Todavía no hay turnos para pedir");
    expect(container).toHaveTextContent("Comunicate con la clínica");
    expect(container).toHaveTextContent(
      "Los turnos ya reservados siguen vigentes",
    );
    expect(screen.queryByRole("link", { name: /prestaciones/i })).toBeNull();
  });

  it("tells a failed load apart from an empty catalogue", () => {
    const { container } = renderAs("PATIENT", {
      treatments: [],
      treatmentsError: "No pudimos cargar las prestaciones.",
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No pudimos cargar las prestaciones.",
    );
    expect(
      screen.getByRole("button", { name: "Reintentar" }),
    ).toBeInTheDocument();
    expect(container).not.toHaveTextContent("Todavía no hay turnos para pedir");
  });
});

describe("Booking as staff", () => {
  it.each([
    ["ADMIN", "/treatments", "Creá una con reserva directa"],
    ["DENTIST", null, "Pedile a administración"],
  ])("tells %s what is missing", (role, href, text) => {
    const { container } = renderAs(role, { treatments: [] });
    expect(container.querySelector("form")).toBeNull();
    expect(container).toHaveTextContent(text);
    expect(container).toHaveTextContent(
      "Los turnos ya reservados siguen vigentes",
    );
    const link = screen.queryByRole("link", { name: "Ir a Prestaciones" });
    if (href) expect(link).toHaveAttribute("href", href);
    else expect(link).toBeNull();
  });

  it("asks a dentist the duration only when there are several", async () => {
    const user = userEvent.setup();
    const { container } = renderAs("DENTIST");
    const treatment = screen.getByLabelText(/^Prestación/);
    expect(
      within(treatment).getByRole("group", { name: "Cirugía" }),
    ).toBeInTheDocument();

    await user.selectOptions(treatment, "1");
    expect(screen.queryByRole("group", { name: /^Duración/ })).toBeNull();
    expect(container).toHaveTextContent("Dura 30 min");

    await user.selectOptions(treatment, "5");
    const durations = screen.getByRole("group", { name: /^Duración/ });
    await user.type(screen.getByLabelText(/^Fecha/), "2030-07-08");
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining("treatmentId=5"),
      expect.anything(),
    );
    await user.click(within(durations).getByRole("radio", { name: "90 min" }));
    await screen.findByRole("button", { name: "10:15–11:45" });
    expect(lastUrl()).toBe(
      "/api/appointments/availability?dentistId=2&date=2030-07-08&treatmentId=5&durationMinutes=90",
    );
    expect(screen.getByLabelText(/^Hora(\s|$)/)).toHaveAttribute(
      "max",
      "16:30",
    );
    const form = /** @type {HTMLFormElement} */ (
      container.querySelector("form")
    );
    expect(new FormData(form).get("durationMinutes")).toBe("90");
    expect(new FormData(form).get("treatmentId")).toBe("5");
  });

  it("offers administration only the enabled professionals", async () => {
    const user = userEvent.setup();
    renderAs("ADMIN");
    const dentist = screen.getByLabelText(/^Odontólogo/);
    const names = () =>
      [.../** @type {HTMLSelectElement} */ (dentist).options]
        .filter((o) => o.value)
        .map((o) => o.value);
    expect(names()).toEqual([]);
    await user.selectOptions(screen.getByLabelText(/^Prestación/), "1");
    await user.selectOptions(dentist, "1");
    expect(names()).toEqual(["2", "1"]);
    await user.selectOptions(screen.getByLabelText(/^Prestación/), "7");
    expect(names()).toEqual(["1"]);
    expect(dentist).toHaveValue("1");
    await user.selectOptions(screen.getByLabelText(/^Prestación/), "5");
    expect(dentist).toHaveValue("");
  });

  it("keeps typed choices and shows its own message when the answer is lost", async () => {
    const user = userEvent.setup();
    renderAs("ADMIN");
    await user.selectOptions(screen.getByLabelText(/^Prestación/), "1");
    await user.type(screen.getByLabelText(/Motivo/), "Dolor");
    const form = /** @type {HTMLFormElement} */ (
      document.querySelector("form")
    );
    const update = vi.fn();
    const after = submit?.({ cancel: vi.fn(), formElement: form });
    await after({ result: { type: "error" }, update });
    expect(update).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveFocus());
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No pudimos confirmar si el turno se guardó",
    );
    expect(screen.getByLabelText(/Motivo/)).toHaveValue("Dolor");
  });

  it("keeps edits typed while the rejected request was pending", async () => {
    const user = userEvent.setup();
    const view = renderAs("ADMIN");
    const reason = screen.getByLabelText(/Motivo/);
    await user.type(reason, "Dolor");
    const form = /** @type {HTMLFormElement} */ (
      document.querySelector("form")
    );
    const after = submit?.({ cancel: vi.fn(), formElement: form });
    await user.type(reason, " fuerte");
    const result = {
      type: "success",
      data: {
        success: false,
        error: "El paciente ya tiene un turno en ese horario",
        oldData: { description: "Dolor" },
      },
    };
    await after({
      result,
      update: async () => {
        await view.rerender({ form: /** @type {any} */ (result.data) });
      },
    });
    expect(reason).toHaveValue("Dolor fuerte");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "El paciente ya tiene un turno en ese horario",
    );
  });
});
