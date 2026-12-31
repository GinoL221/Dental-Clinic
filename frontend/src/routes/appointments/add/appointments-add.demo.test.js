import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/svelte";
import AddPage from "./+page.svelte";
import EditPage from "../edit/[id]/+page.svelte";

const REASONS = ["Control de rutina", "Limpieza dental"];
const demo = {
  demoMode: true,
  demoResetEnabled: false,
  appointmentReasons: REASONS,
};
const people = {
  patients: [{ id: 10, firstName: "Ana", lastName: "Paz" }],
  dentists: [{ id: 20, firstName: "Eva", lastName: "Ruiz" }],
  treatments: [
    {
      id: 1,
      name: "Control",
      specialty: { id: 2, name: "Clínica" },
      durations: [30],
      dentists: [{ id: 20, firstName: "Eva", lastName: "Ruiz" }],
    },
  ],
};

/** @param {HTMLElement} el */
function optionValues(el) {
  return [.../** @type {HTMLSelectElement} */ (el).options].map((o) => o.value);
}

/** @param {any} data */
function renderAdd(data) {
  return render(AddPage, {
    props: { data: /** @type {any} */ ({ ...people, ...data }), form: null },
  });
}

/** @param {string} description @param {any} config */
function renderEdit(description, config) {
  return render(EditPage, {
    props: {
      data: /** @type {any} */ ({
        ...people,
        user: { id: 1, role: "ADMIN" },
        demo: config,
        appointment: {
          id: 1,
          patientId: 10,
          dentistId: 20,
          date: "2030-07-08",
          time: "10:00",
          description,
          status: "SCHEDULED",
        },
      }),
      form: null,
    },
  });
}

describe("Demo appointment reason", () => {
  it.each([
    ["patient", { isPatient: true, user: { id: 10, role: "PATIENT" } }],
    ["staff", { isPatient: false, user: { id: 1, role: "ADMIN" } }],
  ])("offers only the server catalog or blank to %s", (_label, role) => {
    const { container } = renderAdd({ ...role, demo });
    const select = screen.getByLabelText(/Motivo/);
    expect(select.tagName).toBe("SELECT");
    expect(select).toHaveAttribute("name", "description");
    expect(optionValues(select)).toEqual(["", ...REASONS]);
    expect(container.querySelector("textarea")).toBeNull();
  });

  it("keeps free text outside demo mode", () => {
    renderAdd({
      isPatient: false,
      user: { role: "ADMIN" },
      demo: { ...demo, demoMode: false, appointmentReasons: [] },
    });
    expect(screen.getByLabelText(/Motivo/).tagName).toBe("TEXTAREA");
  });

  it("keeps an unchanged legacy reason selectable on edit", () => {
    renderEdit("Dolor en la muela", demo);
    const select = screen.getByLabelText(/Motivo/);
    expect(select).toHaveValue("Dolor en la muela");
    expect(optionValues(select)).toEqual(["", ...REASONS, "Dolor en la muela"]);
  });

  it("does not duplicate a catalog reason on edit", () => {
    renderEdit("Limpieza dental", demo);
    expect(optionValues(screen.getByLabelText(/Motivo/))).toEqual([
      "",
      ...REASONS,
    ]);
  });
});
