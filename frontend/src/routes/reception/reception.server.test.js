import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/svelte";
import { load } from "./+page.server.js";
import Page from "./+page.svelte";
import { createMockEvent } from "../../test/mockFactory.js";

const user = { id: 5, firstName: "Ana", role: "RECEPTIONIST" };

describe("Reception home", () => {
  it("opens only for RECEPTIONIST", async () => {
    const locals = { user, authToken: "tok" };
    expect(await load(createMockEvent({ locals }))).toEqual({ user });
  });

  it.each(["ADMIN", "DENTIST", "PATIENT", "OTHER"])(
    "answers 403 to %s",
    async (role) => {
      const locals = { user: { id: 1, role }, authToken: "tok" };
      await expect(load(createMockEvent({ locals }))).rejects.toMatchObject({
        status: 403,
      });
    },
  );

  it("redirects a visitor to login", async () => {
    await expect(
      load(createMockEvent({ url: new URL("http://localhost/reception") })),
    ).rejects.toMatchObject({
      status: 303,
      location: "/login?redirectTo=%2Freception",
    });
  });

  it("greets by name and links to patient care, with the agenda still unavailable", () => {
    render(Page, { props: { data: /** @type {any} */ ({ user }) } });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Hola, Ana",
    );
    expect(screen.getByText("Recepción")).toBeInTheDocument();
    expect(
      screen.getByText("La agenda del día todavía no está disponible"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Buscar un paciente" }),
    ).toHaveAttribute("href", "/reception/patients");
  });
});
