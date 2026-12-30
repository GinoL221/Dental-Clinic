import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/svelte";
import ListPage from "./+page.svelte";
import AddPage from "./add/+page.svelte";

vi.mock("$app/navigation", () => ({ beforeNavigate: vi.fn() }));

/** @param {any} data */
function renderList(data) {
  return render(ListPage, {
    props: { data: /** @type {any} */ ({ user: { role: "ADMIN" }, ...data }) },
  });
}

describe("Receptionists screens", () => {
  it("lists accounts without edit or delete actions", () => {
    renderList({
      receptionists: [
        { id: 7, firstName: "Ana", lastName: "Ruiz", email: "a@x.test" },
      ],
    });
    expect(screen.getByRole("cell", { name: "Ana Ruiz" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /eliminar|editar/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Agregar recepcionista/ }),
    ).toHaveAttribute("href", "/receptionists/add");
  });

  it("offers a single add link when there are no accounts", () => {
    renderList({ receptionists: [] });
    expect(
      screen.getByText("Todavía no hay cuentas de recepción"),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: /Agregar recepcionista/ }),
    ).toHaveLength(1);
  });

  it("does not present a failed load as an empty list", () => {
    renderList({ receptionists: [], error: "Error al cargar" });
    expect(screen.getByRole("alert")).toHaveTextContent("Error al cargar");
    expect(
      screen.queryByText("Todavía no hay cuentas de recepción"),
    ).not.toBeInTheDocument();
  });

  it("asks for name and email only", () => {
    const { container } = render(AddPage, { props: { form: null } });
    expect(
      [...container.querySelectorAll("input")].map((input) => input.name),
    ).toEqual(["firstName", "lastName", "email"]);
  });

  it("shows the temporary password once, outside any link", () => {
    const { container } = render(AddPage, {
      props: {
        form: /** @type {any} */ ({
          created: true,
          temporaryPassword: "Temp-abc",
          createdEmail: "a@x.test",
          createdName: "Ana Ruiz",
        }),
      },
    });
    expect(screen.getByText("Temp-abc")).toBeInTheDocument();
    expect(screen.getByText(/se muestra una sola vez/)).toBeInTheDocument();
    for (const link of container.querySelectorAll("a")) {
      expect(link.getAttribute("href")).not.toContain("Temp-abc");
    }
  });
});
