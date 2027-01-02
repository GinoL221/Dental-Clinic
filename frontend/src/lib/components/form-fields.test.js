import { describe, expect, it } from "vitest";
import { createRawSnippet } from "svelte";
import { render, screen } from "@testing-library/svelte";
import ChoiceGroup from "./ChoiceGroup.svelte";
import Field from "./Field.svelte";
import FieldFrame from "./FieldFrame.svelte";

const sources = /** @type {Record<string, string>} */ (
  import.meta.glob("/src/**/*.svelte", {
    eager: true,
    query: "?raw",
    import: "default",
  })
);

// The patient screens have their own look and `patient-field-error`, which is not
// counted here.
// Screens that still write their errors by hand. Take out each one that moves to
// the shared components; never add one.
const PENDING = [
  "/src/lib/components/DurationChoice.svelte",
  "/src/lib/components/PasswordField.svelte",
  "/src/lib/components/TreatmentFields.svelte",
  "/src/routes/reception/patients/identify/+page.svelte",
  "/src/routes/receptionists/add/+page.svelte",
  "/src/routes/users/register/+page.svelte",
];

describe("form fields", () => {
  it("writes errors by hand only on the pending screens", () => {
    const byHand = Object.keys(sources)
      .filter((path) => /class="([^"]* )?field-error[ "]/.test(sources[path]))
      .filter((path) => !path.endsWith("/FieldError.svelte"))
      .sort();
    expect(byHand).toEqual(PENDING);
  });

  it("ties a field to its label and its error", () => {
    render(Field, {
      props: { name: "dni", label: "DNI", required: true, error: "Falta." },
    });
    const input = screen.getByLabelText(/^DNI \*$/);
    expect(input).toBeRequired();
    expect(input).toBeInvalid();
    expect(input).toHaveClass("is-invalid");
    expect(input).toHaveAccessibleDescription("Falta.");
  });

  it("starts empty without a value", () => {
    render(Field, { props: { name: "street", label: "Calle" } });
    expect(screen.getByLabelText("Calle")).toHaveValue("");
  });

  it("shows a locked field and still sends its value", () => {
    const { container } = render(Field, {
      props: {
        name: "dni",
        label: "DNI",
        value: 7,
        lockedNote: "Lo cambia administración.",
      },
    });
    const input = screen.getByLabelText("DNI");
    expect(input).toBeDisabled();
    expect(input).toHaveValue("7");
    expect(input).not.toHaveAttribute("name");
    expect(input).toHaveAccessibleDescription("Lo cambia administración.");
    expect(container.querySelector('input[type="hidden"]')).toHaveAttribute(
      "name",
      "dni",
    );
    expect(container.querySelector('input[type="hidden"]')).toHaveValue("7");
  });

  it("leaves a correct field without marks", () => {
    render(Field, { props: { name: "street", label: "Calle", value: "Sur" } });
    const input = screen.getByLabelText("Calle");
    expect(input).toHaveValue("Sur");
    expect(input).not.toBeRequired();
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input).not.toHaveAttribute("aria-describedby");
    expect(input).not.toHaveClass("is-invalid");
  });

  it("tells any control its error, its note and its help, in that order", () => {
    render(FieldFrame, {
      props: {
        name: "dentistId",
        label: "Odontólogo",
        error: "Falta.",
        note: "Es tu agenda.",
        helpId: "hours",
        children: createRawSnippet(
          (
            /** @type {() => { invalid: boolean, describedBy?: string }} */ field,
          ) => ({
            render: () =>
              `<select id="dentistId" aria-describedby="${field().describedBy}" aria-invalid="${field().invalid}"></select>`,
          }),
        ),
      },
    });
    const select = screen.getByLabelText("Odontólogo");
    expect(select).toBeInvalid();
    expect(select).toHaveAttribute(
      "aria-describedby",
      "dentistId-error dentistId-role-note hours",
    );
    expect(select).toHaveAccessibleDescription("Falta. Es tu agenda.");
  });

  it.each([
    ["Elegí una.", "day-error"],
    [undefined, "none"],
  ])("frames a group of options with error %s", (error, describedBy) => {
    render(ChoiceGroup, {
      props: {
        name: "day",
        error,
        legend: createRawSnippet(() => ({ render: () => "<span>Día</span>" })),
        children: createRawSnippet(
          (/** @type {() => string | undefined} */ id) => ({
            render: () => `<i>${id() ?? "none"}</i>`,
          }),
        ),
      },
    });
    const group = screen.getByRole("group", { name: "Día" });
    expect(group).toHaveTextContent(describedBy);
    expect(group.classList.contains("wrong")).toBe(Boolean(error));
    if (error)
      expect(document.getElementById(describedBy)).toHaveTextContent(error);
  });
});
