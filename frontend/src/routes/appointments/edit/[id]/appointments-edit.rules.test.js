import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/svelte";
import Page from "./+page.svelte";

/**
 * @param {Record<string, any>} overrides
 * @param {any} [form]
 */
function renderPage(overrides, form = null) {
  return render(Page, { props: { data: pageData(overrides), form } });
}

/** @param {Record<string, any>} overrides */
function renderEdit(overrides) {
  return renderPage(overrides).container;
}

/**
 * @param {Record<string, any>} overrides
 * @returns {any}
 */
function pageData(overrides) {
  return {
    user: { id: 1, role: "ADMIN" },
    appointment: {
      id: 1,
      patientId: 10,
      dentistId: 20,
      date: "2030-07-08",
      time: "10:00",
      description: "Control",
      status: "SCHEDULED",
      ...overrides,
    },
    patients: [
      { id: 10, firstName: "Ana", lastName: "Paz", email: "ana@test.dev" },
      { id: 11, firstName: "Leo", lastName: "Sosa", email: "leo@test.dev" },
    ],
    dentists: [
      { id: 20, firstName: "Eva", lastName: "Ruiz", registrationNumber: 1 },
      { id: 21, firstName: "Juan", lastName: "Vera", registrationNumber: 2 },
    ],
  };
}

describe("Appointment edit: quarter-hour grid", () => {
  it("rejects a new off-grid time and accepts the grid", async () => {
    renderEdit({});
    const time = screen.getByLabelText(/^Hora/);
    await fireEvent.input(time, { target: { value: "10:10" } });
    expect(time).toBeInvalid();
    await fireEvent.input(time, { target: { value: "10:15" } });
    expect(time).toBeValid();
  });

  it("keeps a stored 10:10 until the reservation changes", async () => {
    renderEdit({ time: "10:10" });
    const time = screen.getByLabelText(/^Hora/);
    expect(time).toBeValid();
    await fireEvent.change(screen.getByLabelText(/^Odontólogo/), {
      target: { value: "21" },
    });
    expect(time).toBeInvalid();
  });
});

describe("Appointment edit: what each status allows", () => {
  it("locks the reservation while in progress but still submits it", () => {
    const container = renderEdit({ status: "IN_PROGRESS" });

    expect(screen.getByLabelText(/^Seleccionar Paciente/)).toBeDisabled();
    expect(screen.getByLabelText(/^Odontólogo/)).toBeDisabled();
    expect(screen.getByLabelText(/^Fecha/)).toHaveAttribute("readonly");
    expect(screen.getByLabelText(/^Hora/)).toHaveAttribute("readonly");
    expect(screen.getByLabelText(/^Descripción/)).toBeEnabled();
    expect(screen.getByLabelText(/^Estado/)).toBeEnabled();
    expect(screen.getByText(/El turno está en curso/)).toBeInTheDocument();

    const sent = new FormData(
      /** @type {HTMLFormElement} */ (container.querySelector("form")),
    );
    expect(Object.fromEntries(sent)).toEqual({
      patientId: "10",
      dentistId: "20",
      appointmentDate: "2030-07-08",
      appointmentTime: "10:00",
      description: "Control",
      status: "IN_PROGRESS",
    });
  });

  it.each(["server render", "live update"])(
    "drops a rejected move once another session started the appointment (%s)",
    async (mode) => {
      const rejected = {
        error: "El turno está en curso",
        oldData: {
          patientId: "11",
          dentistId: "21",
          appointmentDate: "2030-07-09",
          appointmentTime: "11:00",
          description: "Motivo nuevo",
          status: "SCHEDULED",
        },
      };
      const live = mode === "live update";
      const { container, rerender } = renderPage(
        { status: live ? "SCHEDULED" : "IN_PROGRESS" },
        live ? null : rejected,
      );
      if (live) {
        // Kit applies the action result first and reloads the row afterwards.
        await rerender({ form: /** @type {any} */ (rejected) });
        expect(screen.getByLabelText(/^Hora/)).toHaveValue("11:00");
        await rerender({ data: pageData({ status: "IN_PROGRESS" }) });
      }

      const sent = new FormData(
        /** @type {HTMLFormElement} */ (container.querySelector("form")),
      );
      expect(Object.fromEntries(sent)).toEqual({
        patientId: "10",
        dentistId: "20",
        appointmentDate: "2030-07-08",
        appointmentTime: "10:00",
        description: "Motivo nuevo",
        status: "IN_PROGRESS",
      });
    },
  );

  it.each(["COMPLETED", "CANCELLED"])(
    "shows a %s appointment without a form",
    (status) => {
      const container = renderEdit({ status });

      expect(container.querySelector("form")).toBeNull();
      expect(screen.getByText(/ya no se puede modificar/)).toBeInTheDocument();
      expect(container).toHaveTextContent("Ana Paz");
      expect(container).toHaveTextContent("Eva Ruiz");
      expect(container).toHaveTextContent("08/07/2030");
      expect(container).toHaveTextContent("10:00");
      expect(container).toHaveTextContent("Control");
    },
  );
});
