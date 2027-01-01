import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import Page from "./+page.svelte";

const EVA = { id: 20, firstName: "Eva", lastName: "Ruiz" };
const JUAN = { id: 21, firstName: "Juan", lastName: "Vera" };
const LEO = { id: 22, firstName: "Leo", lastName: "Sosa" };
const CLEANING = {
  id: 7,
  name: "Limpieza",
  specialty: { id: 2, name: "Clínica" },
  durations: [45],
  dentists: [JUAN],
};
const EXTRACTION = {
  id: 5,
  name: "Extracción",
  specialty: { id: 1, name: "Cirugía" },
  durations: [60, 90],
  dentists: [EVA],
};

const STORED = { treatmentId: 9, treatmentName: "Ajuste", durationMinutes: 45 };

/**
 * @param {Record<string, any>} [appointment]
 * @param {Record<string, any>} [data]
 * @param {string} [role]
 */
function renderEdit(appointment = STORED, data = {}, role = "ADMIN") {
  const { container, rerender } = render(Page, {
    props: {
      data: /** @type {any} */ ({
        user: { id: role === "ADMIN" ? 1 : 20, role },
        appointment: {
          id: 3,
          patientId: 10,
          dentistId: 20,
          date: "2030-07-08",
          time: "10:00",
          description: "Control",
          status: "SCHEDULED",
          durationMinutes: 30,
          ...appointment,
        },
        patients: [{ id: 10, firstName: "Ana", lastName: "Paz" }],
        dentists: [EVA, JUAN, LEO],
        treatments: [CLEANING, EXTRACTION],
        treatmentsError: "",
        storedDentistIds: role === "ADMIN" ? [21] : null,
        ...data,
      }),
      form: null,
    },
  });
  const form = () =>
    Object.fromEntries(
      new FormData(
        /** @type {HTMLFormElement} */ (container.querySelector("form")),
      ),
    );
  return { container, form, rerender };
}

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock
    .mockReset()
    .mockImplementation(
      async () => new Response(JSON.stringify(["10:00", "11:00"])),
    );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const lastUrl = () => fetchMock.mock.calls.at(-1)?.[0];
const dentistValues = () =>
  [
    .../** @type {HTMLSelectElement} */ (screen.getByLabelText(/^Odontólogo/))
      .options,
  ]
    .map((o) => o.value)
    .filter(Boolean);
const treatmentSelect = () => screen.getByLabelText(/^Prestación/);

describe("Editing an appointment with a stored treatment", () => {
  it("shows it, keeps it without asking and offers its own slot", async () => {
    const { form } = renderEdit();
    expect(treatmentSelect()).toHaveDisplayValue("Ajuste (45 min), la actual");
    await screen.findByRole("button", { name: "10:00–10:45" });
    expect(lastUrl()).toBe(
      "/api/appointments/availability?dentistId=20&date=2030-07-08&appointmentId=3&patientId=10",
    );
    expect(form().treatmentId).toBe("");
    expect(form()).not.toHaveProperty("durationMinutes");
    expect(screen.getByLabelText(/^Hora(\s|$)/)).toHaveValue("10:00");
  });

  it("offers administration the enabled professionals and the current one", () => {
    renderEdit();
    expect(dentistValues()).toEqual(["20", "21"]);
  });

  it("offers only the current one when the enabled ones are unknown", () => {
    renderEdit(STORED, {
      storedDentistIds: null,
      treatmentsError: "No pudimos cargar las prestaciones.",
    });
    expect(dentistValues()).toEqual(["20"]);
    expect(
      screen.getByRole("button", { name: "Reintentar" }),
    ).toBeInTheDocument();
  });

  it("sends the new treatment and clears a professional that does not perform it", async () => {
    const user = userEvent.setup();
    const { form } = renderEdit();
    await user.selectOptions(treatmentSelect(), "7");
    expect(dentistValues()).toEqual(["21"]);
    expect(screen.getByLabelText(/^Odontólogo/)).toHaveValue("");
    await user.selectOptions(screen.getByLabelText(/^Odontólogo/), "21");
    await screen.findByRole("button", { name: "11:00–11:45" });
    expect(lastUrl()).toBe(
      "/api/appointments/availability?dentistId=21&date=2030-07-08&appointmentId=3&treatmentId=7&durationMinutes=45&patientId=10",
    );
    expect(form()).toMatchObject({ treatmentId: "7", durationMinutes: "45" });
  });

  it("shows a chosen treatment as the current one once it was stored", async () => {
    const user = userEvent.setup();
    const { form, rerender } = renderEdit();
    await user.selectOptions(treatmentSelect(), "7");
    await user.selectOptions(screen.getByLabelText(/^Odontólogo/), "21");

    // The data was saved, the status change was not: the row is reloaded.
    await rerender({
      data: /** @type {any} */ ({
        user: { id: 1, role: "ADMIN" },
        appointment: {
          id: 3,
          patientId: 10,
          dentistId: 21,
          date: "2030-07-08",
          time: "10:00",
          description: "Control",
          status: "SCHEDULED",
          treatmentId: 7,
          treatmentName: "Limpieza",
          durationMinutes: 45,
        },
        patients: [{ id: 10, firstName: "Ana", lastName: "Paz" }],
        dentists: [EVA, JUAN, LEO],
        treatments: [CLEANING, EXTRACTION],
        treatmentsError: "",
        storedDentistIds: [21],
      }),
    });

    expect(treatmentSelect()).toHaveDisplayValue(
      "Limpieza (45 min), la actual",
    );
    expect(form().treatmentId).toBe("");
    expect(form()).toMatchObject({ dentistId: "21", appointmentTime: "10:00" });
  });

  it("lets a dentist change only the duration of the stored treatment", async () => {
    const user = userEvent.setup();
    const { form } = renderEdit(
      { treatmentId: 5, treatmentName: "Extracción", durationMinutes: 60 },
      {},
      "DENTIST",
    );
    const durations = screen.getByRole("group", { name: /^Duración/ });
    expect(
      within(durations).getByRole("radio", { name: "60 min" }),
    ).toBeChecked();
    await user.click(within(durations).getByRole("radio", { name: "90 min" }));
    await screen.findByRole("button", { name: "11:00–12:30" });
    expect(lastUrl()).toContain("treatmentId=5&durationMinutes=90");
    expect(form()).toMatchObject({ treatmentId: "5", durationMinutes: "90" });
  });

  it("does not ask administration to resize the stored treatment", () => {
    renderEdit({
      treatmentId: 5,
      treatmentName: "Extracción",
      durationMinutes: 60,
    });
    expect(screen.queryByRole("group", { name: /^Duración/ })).toBeNull();
  });
});

describe("Editing an appointment without a treatment", () => {
  it("shows no times until one is chosen, and edits the reason alone", async () => {
    const user = userEvent.setup();
    const { container, form } = renderEdit({ treatmentName: null });
    expect(treatmentSelect()).toHaveDisplayValue(
      "Sin prestación registrada (30 min)",
    );
    expect(container).toHaveTextContent(
      "Para cambiar horario, odontólogo o paciente, elegí una prestación.",
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.querySelector(".auth-slot-chip")).toBeNull();
    expect(form().treatmentId).toBe("");

    await user.selectOptions(treatmentSelect(), "7");
    await user.selectOptions(screen.getByLabelText(/^Odontólogo/), "21");
    await screen.findByRole("button", { name: "10:00–10:45" });
  });
});

describe("Editing what cannot move", () => {
  it("shows the treatment of an appointment in progress without choices", () => {
    const { container } = renderEdit({ ...STORED, status: "IN_PROGRESS" });
    expect(container).toHaveTextContent("Ajuste (45 min)");
    expect(screen.queryByRole("combobox", { name: /^Prestación/ })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [STORED, "Ajuste (45 min)", "10:00–10:45"],
    [
      { treatmentName: null },
      "Sin prestación registrada (30 min)",
      "10:00–10:30",
    ],
  ])(
    "shows the treatment and range of a finished one",
    (appointment, label, range) => {
      const { container } = renderEdit({ ...appointment, status: "COMPLETED" });
      expect(container).toHaveTextContent(label);
      expect(screen.getByText(range)).toBeInTheDocument();
    },
  );

  it.each(["SCHEDULED", "IN_PROGRESS"])(
    "shows the booked range while %s",
    (status) => {
      const { container } = renderEdit({ ...STORED, status });
      expect(container).toHaveTextContent("Reservado: 08/07/2030, 10:00–10:45");
    },
  );

  it("asks for the duration before sending, until one is chosen", async () => {
    const user = userEvent.setup();
    const { container } = renderEdit();
    await user.selectOptions(treatmentSelect(), "5");
    await user.selectOptions(screen.getByLabelText(/^Odontólogo/), "20");
    await user.click(screen.getByRole("button", { name: "Actualizar Turno" }));
    expect(screen.getByText("Elegí la duración.")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "60 min" })).toHaveFocus(),
    );
    await user.click(screen.getByRole("radio", { name: "90 min" }));
    expect(screen.queryByText("Elegí la duración.")).toBeNull();
    expect(
      container.querySelector('input[name="durationMinutes"]'),
    ).toHaveValue("90");
  });
});
