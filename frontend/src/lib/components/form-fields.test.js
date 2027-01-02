import { describe, expect, it } from "vitest";
import { createRawSnippet } from "svelte";
import { render, screen } from "@testing-library/svelte";
import ChoiceGroup from "./ChoiceGroup.svelte";
import Field from "./Field.svelte";

const sources = /** @type {Record<string, string>} */ (
  import.meta.glob("/src/**/*.svelte", {
    eager: true,
    query: "?raw",
    import: "default",
  })
);

// Screens that still write their errors by hand. Take out each one that moves to
// Field, ChoiceGroup or FieldError; never add one.
const PENDING = [
  "/src/lib/components/DurationChoice.svelte",
  "/src/lib/components/PasswordField.svelte",
  "/src/lib/components/TreatmentFields.svelte",
  "/src/routes/appointments/add/+page.svelte",
  "/src/routes/appointments/edit/[id]/+page.svelte",
  "/src/routes/dentists/add/+page.svelte",
  "/src/routes/dentists/edit/[id]/+page.svelte",
  "/src/routes/patients/add/+page.svelte",
  "/src/routes/patients/edit/[id]/+page.svelte",
  "/src/routes/reception/patients/identify/+page.svelte",
  "/src/routes/receptionists/add/+page.svelte",
  "/src/routes/users/register/+page.svelte",
];

describe("form fields", () => {
  it("writes errors by hand only on the pending screens", () => {
    const byHand = Object.keys(sources)
      .filter((path) => /class="[^"]*\bfield-error\b/.test(sources[path]))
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

  it("leaves a correct field without marks", () => {
    render(Field, { props: { name: "street", label: "Calle", value: "Sur" } });
    const input = screen.getByLabelText("Calle");
    expect(input).toHaveValue("Sur");
    expect(input).not.toBeRequired();
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input).not.toHaveAttribute("aria-describedby");
    expect(input).not.toHaveClass("is-invalid");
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
