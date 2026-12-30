import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/svelte";
import Page from "./+page.svelte";

/**
 * Mirrors backend AppointmentScheduleValidator/ScheduleGuard: a stored schedule
 * outside 08:00–17:30 stays editable only while date, time and participants are
 * kept; any new reservation is capped again.
 */

/**
 * @param {Record<string, any>} [overrides]
 * @param {any} [form]
 */
function renderEdit(overrides = {}, form = null, demoMode = false) {
  const appointment = {
    id: 1,
    patientId: 10,
    dentistId: 20,
    date: "2030-07-08",
    time: "18:00",
    description: "Control",
    status: "SCHEDULED",
    ...overrides,
  };
  const data = {
    demo: { demoMode, appointmentReasons: ["Limpieza dental"] },
    user: { id: 1, role: "ADMIN" },
    appointment,
    patients: [
      { id: 10, firstName: "Ana", lastName: "Paz", email: "ana@test.dev" },
      { id: 11, firstName: "Leo", lastName: "Sosa", email: "leo@test.dev" },
    ],
    dentists: [
      { id: 20, firstName: "Eva", lastName: "Ruiz", registrationNumber: 1 },
      { id: 21, firstName: "Juan", lastName: "Vera", registrationNumber: 2 },
    ],
  };
  const { container } = render(Page, {
    props: { data: /** @type {any} */ (data), form },
  });
  return {
    formElement: /** @type {HTMLFormElement} */ (
      container.querySelector("form")
    ),
    date: screen.getByLabelText(/^Fecha/),
    time: /** @type {HTMLInputElement} */ (screen.getByLabelText(/^Hora/)),
    patient: screen.getByLabelText(/^Seleccionar Paciente/),
    dentist: screen.getByLabelText(/^Odontólogo/),
    description: screen.getByLabelText(/^Descripción/),
  };
}

describe("Demo reason after a failed save", () => {
  it.each([
    ["uno\r\ndos", "uno\ndos"],
    ["Limpieza dental", "Limpieza dental"],
    ["", ""],
  ])("resubmits the selected value for %j", (submitted, expected) => {
    const { description, formElement } = renderEdit(
      { description: "uno\ndos" },
      { oldData: { description: submitted } },
      true,
    );
    expect(description).toHaveValue(expected);
    expect(new FormData(formElement).get("description")).toBe(expected);
  });
});

describe("Appointment edit: legacy out-of-hours schedule", () => {
  it.each(["18:00", "07:00"])(
    "allows a description-only edit of a stored %s appointment",
    async (stored) => {
      const { formElement, time, description } = renderEdit({ time: stored });

      await fireEvent.input(description, { target: { value: "Dolor" } });

      expect(time.value).toBe(stored);
      expect(time.validity.valid).toBe(true);
      expect(formElement.checkValidity()).toBe(true);
    },
  );

  it("caps a new time at 17:30 and restores the exception when reverted", async () => {
    const { time } = renderEdit();

    await fireEvent.input(time, { target: { value: "17:31" } });
    expect(time).toHaveAttribute("max", "17:30");
    expect(time).toBeInvalid();

    await fireEvent.input(time, { target: { value: "17:30" } });
    expect(time).toBeValid();

    await fireEvent.input(time, { target: { value: "07:59" } });
    expect(time).toBeInvalid();

    await fireEvent.input(time, { target: { value: "18:00" } });
    expect(time).toBeValid();
  });

  it.each([
    ["date", "2030-07-09"],
    ["patient", "11"],
    ["dentist", "21"],
  ])("caps the stored time when the %s changes", async (field, value) => {
    const fields = renderEdit();
    const control = fields[/** @type {"date"} */ (field)];

    if (field === "date") {
      await fireEvent.input(control, { target: { value } });
    } else {
      await fireEvent.change(control, { target: { value } });
    }

    expect(fields.time).toHaveAttribute("max", "17:30");
    expect(fields.time).toBeInvalid();
  });

  it("keeps the cap when a failed submit returns a changed schedule", () => {
    const { time } = renderEdit(
      {},
      {
        error: "No se pudo guardar",
        oldData: {
          patientId: "10",
          dentistId: "20",
          appointmentDate: "2030-07-08",
          appointmentTime: "18:15",
          description: "Control",
          status: "SCHEDULED",
        },
      },
    );

    expect(time.value).toBe("18:15");
    expect(time).toBeInvalid();
  });
});
