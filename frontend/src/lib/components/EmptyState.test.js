import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/svelte";
import EmptyState from "./EmptyState.svelte";

describe("EmptyState", () => {
  it("renders default title, message, h2 heading, and decorative unified tooth illustration", () => {
    const { container } = render(EmptyState);

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "No se encontraron resultados",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Modificá tu búsqueda o agregá un nuevo registro."),
    ).toBeInTheDocument();

    const art = container.querySelector("svg.empty-state-art");
    expect(art).not.toBeNull();
    expect(art).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector(".empty-tooth-smile")).not.toBeNull();
    expect(container.querySelector(".empty-error-badge")).toBeNull();
  });

  it("renders custom title, message, error variant, and heading level", () => {
    const { container } = render(EmptyState, {
      props: {
        title: "Error al cargar turnos",
        message: "No pudimos traer la lista. Probá de nuevo en un momento.",
        variant: "error",
        level: 3,
      },
    });

    expect(
      screen.getByRole("heading", {
        level: 3,
        name: "Error al cargar turnos",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "No pudimos traer la lista. Probá de nuevo en un momento.",
      ),
    ).toBeInTheDocument();

    const art = container.querySelector("svg.empty-state-art");
    expect(art).not.toBeNull();
    expect(art).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector(".empty-error-badge")).not.toBeNull();
    expect(container.querySelector(".empty-tooth-smile")).toBeNull();
  });
});
