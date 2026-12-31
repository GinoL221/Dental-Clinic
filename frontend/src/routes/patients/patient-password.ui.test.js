import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import Page from "./+page.svelte";

vi.mock("$app/navigation", () => ({ beforeNavigate: vi.fn() }));
vi.mock("$app/forms", () => ({ enhance: vi.fn(() => ({})) }));

const patient = {
  id: 7,
  firstName: "Ana",
  lastName: "Ruiz",
  email: "a@x.test",
  cardIdentity: "12345678",
};
/** @param {string} role */
function renderPage(role) {
  return render(Page, {
    props: {
      data: /** @type {any} */ ({ user: { role }, patients: [patient] }),
      form: null,
    },
  });
}

describe("Patient password reset UI (S7)", () => {
  it("offers administration a named action and confirms its consequences", async () => {
    const user = userEvent.setup();
    renderPage("ADMIN");
    await user.click(
      screen.getByRole("button", {
        name: "Generar contraseña nueva para Ana Ruiz",
      }),
    );
    expect(
      screen.getByText(/La contraseña actual de Ana Ruiz/),
    ).toHaveTextContent(/sesiones/i);
    expect(
      screen.getByRole("link", { name: /Editar paciente Ana Ruiz/ }),
    ).toBeInTheDocument();
  });
  it("does not offer the action to dentists", () => {
    renderPage("DENTIST");
    expect(
      screen.queryByRole("button", { name: /Generar contraseña nueva/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Ana Ruiz")).toBeInTheDocument();
  });
  it("shows the one-time credential in the shared guarded panel", async () => {
    const user = userEvent.setup();
    render(Page, {
      props: {
        data: /** @type {any} */ ({
          user: { role: "ADMIN" },
          patients: [patient],
        }),
        form: /** @type {any} */ ({
          reset: true,
          resetId: "7",
          temporaryPassword: "Temp-abc",
          personName: "Ana Ruiz",
          personEmail: "a@x.test",
        }),
      },
    });
    expect(screen.getByText("Temp-abc")).toBeInTheDocument();
    expect(screen.getByText(/se muestra una sola vez/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Copiar clave" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Volver al listado" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Todavía no copiaste/);
    await user.click(screen.getByRole("button", { name: "Volver al listado" }));
    expect(screen.queryByText("Temp-abc")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Generar contraseña nueva para Ana Ruiz",
      }),
    ).toHaveFocus();
  });
});
