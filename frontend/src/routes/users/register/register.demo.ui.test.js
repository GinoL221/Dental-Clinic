import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import Page from "./+page.svelte";
import DemoNotice from "#lib/components/DemoNotice.svelte";

vi.mock("$app/navigation", () => ({ beforeNavigate: vi.fn() }));

const DEMO = {
  demoMode: true,
  demoResetEnabled: true,
  appointmentReasons: [],
};
const CREATED = {
  success: true,
  demoAccount: { email: "demo-1@example.invalid", password: "generated-pass" },
  continueTo: "/appointments/add?date=2027-01-04&fromCover=1",
};

/** @param {any} demo @param {any} [form] */
function renderPage(demo, form = null) {
  return render(Page, {
    props: { data: /** @type {any} */ ({ demo }), form },
  });
}

describe("Register page", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("keeps the personal data form outside demo mode", () => {
    renderPage({ ...DEMO, demoMode: false });
    expect(screen.getByLabelText(/^Nombre/)).toBeInTheDocument();
    expect(screen.getByText(/atención médica/)).toBeInTheDocument();
  });

  it("asks for nothing in demo mode", () => {
    const { container } = renderPage(DEMO);
    expect(
      container.querySelectorAll('input:not([type="hidden"])'),
    ).toHaveLength(0);
    expect(
      screen.getByRole("button", { name: "Crear cuenta de prueba" }),
    ).toBeEnabled();
    expect(screen.queryByText(/atención médica/)).not.toBeInTheDocument();
  });

  it("offers no form when the configuration is unknown", () => {
    const { container } = renderPage(null);
    expect(container.querySelector("form")).toBeNull();
    expect(screen.getByRole("link", { name: "Reintentar" })).toHaveAttribute(
      "data-sveltekit-reload",
    );
  });

  it("shows the credentials for manual or one-click copy and a full-load continuation", async () => {
    const user = userEvent.setup();
    renderPage(DEMO, CREATED);

    const email = screen.getByLabelText("Correo de prueba");
    expect(email).toHaveValue("demo-1@example.invalid");
    expect(email).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Contraseña de prueba")).toHaveValue(
      "generated-pass",
    );
    const next = screen.getByRole("link", { name: "Continuar con mi turno" });
    expect(next).toHaveAttribute("href", CREATED.continueTo);
    expect(next).toHaveAttribute("data-sveltekit-reload");

    await user.click(
      screen.getByRole("button", { name: "Copiar correo de prueba" }),
    );
    expect(await navigator.clipboard.readText()).toBe("demo-1@example.invalid");
    expect(await screen.findByText("Correo copiado.")).toBeInTheDocument();
  });

  it("explains the manual fallback when copying fails", async () => {
    const user = userEvent.setup();
    renderPage(DEMO, CREATED);
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(
      new Error("denied"),
    );

    await user.click(
      screen.getByRole("button", { name: "Copiar contraseña de prueba" }),
    );
    expect(await screen.findByText(/No se pudo copiar/)).toBeInTheDocument();
  });
});

describe("DemoNotice", () => {
  it("warns, and mentions the reset only when it is active", async () => {
    const view = render(DemoNotice, { props: { demo: DEMO } });
    expect(view.container).toHaveTextContent(
      "No ingreses datos personales ni clínicos reales",
    );
    expect(view.container).toHaveTextContent("Los datos son compartidos");
    expect(view.container).toHaveTextContent("se restablecen periódicamente");

    await view.rerender({ demo: { ...DEMO, demoResetEnabled: false } });
    expect(view.container).not.toHaveTextContent("restablecen");
  });

  it("is silent in normal mode and cautious when unknown", async () => {
    const view = render(DemoNotice, {
      props: { demo: { ...DEMO, demoMode: false } },
    });
    expect(view.container).not.toHaveTextContent("demostración");

    await view.rerender({ demo: null });
    expect(view.container).toHaveTextContent("No pudimos comprobar");
  });
});
