import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { tick } from "svelte";
import { enhance } from "$app/forms";
import { beforeNavigate } from "$app/navigation";
import { UNCONFIRMED_RESET_MESSAGE } from "../receptionists/resetMessages.js";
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

async function pendingReset() {
  vi.clearAllMocks();
  const user = userEvent.setup();
  const view = renderPage("ADMIN");
  const opener = screen.getByRole("button", {
    name: "Generar contraseña nueva para Ana Ruiz",
  });
  await user.click(opener);
  // jsdom lacks showModal(); mirror its open state for accessibility queries.
  const dialog = view.container.querySelector("dialog");
  if (dialog && typeof dialog.showModal !== "function") dialog.open = true;
  const [, submit] = /** @type {any} */ (
    vi.mocked(enhance).mock.calls.find(([form]) => form.contains(opener))
  );
  const finish = submit({ cancel: vi.fn() });
  const guard = vi.mocked(beforeNavigate).mock.calls[0][0];
  async function navigate(/** @type {string} */ type) {
    const cancel = vi.fn();
    guard(/** @type {any} */ ({ type, cancel }));
    await tick();
    return cancel;
  }
  const data = {
    reset: true,
    resetId: "7",
    temporaryPassword: "Temp-abc",
    personName: "Ana Ruiz",
    personEmail: patient.email,
  };
  async function deliver() {
    // Applying a successful action through the router can undo a pending Back.
    const update = vi.fn();
    await finish({ result: { type: "success", data }, update });
    expect(update).not.toHaveBeenCalled();
    await tick();
    expect(screen.getByText(data.temporaryPassword)).toBeInTheDocument();
  }
  async function reject(/** @type {any} */ result) {
    await finish({ result, update: vi.fn() });
    await tick();
    expect(dialog).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    return screen.getByRole("alert");
  }
  return { navigate, deliver, reject };
}

describe("Pending patient reset navigation", () => {
  it("warns before programmatic navigation and keeps the response", async () => {
    const { navigate, deliver } = await pendingReset();
    expect(await navigate("goto")).toHaveBeenCalledOnce();
    expect(screen.getByRole("alert")).toHaveTextContent(/contraseña nueva/);
    await deliver();
  });

  it("keeps the answer if a second navigation never commits", async () => {
    const { navigate, deliver } = await pendingReset();
    expect(await navigate("popstate")).toHaveBeenCalledOnce();
    expect(await navigate("popstate")).not.toHaveBeenCalled();
    // The router supersedes the exit: the patient list remains mounted.
    await deliver();
  });
});

describe("Failed patient password reset", () => {
  it("names the patient and shows the server message", async () => {
    const { reject } = await pendingReset();
    const alert = await reject({
      type: "failure",
      status: 409,
      data: { error: "La cuenta cambió. Volvé a intentarlo." },
    });
    expect(alert).toHaveTextContent(
      "Ana Ruiz: La cuenta cambió. Volvé a intentarlo.",
    );
  });

  it("shows the server message when a successful action reports a reset error", async () => {
    const { reject } = await pendingReset();
    const alert = await reject({
      type: "success",
      data: { success: false, error: "La cuenta cambió. Volvé a intentarlo." },
    });
    expect(alert).toHaveTextContent(
      "Ana Ruiz: La cuenta cambió. Volvé a intentarlo.",
    );
  });

  it("says the result is unconfirmed when the action breaks", async () => {
    const { reject } = await pendingReset();
    const alert = await reject({ type: "error", error: new Error("boom") });
    expect(alert).toHaveTextContent(`Ana Ruiz: ${UNCONFIRMED_RESET_MESSAGE}`);
    expect(alert).not.toHaveTextContent("boom");
  });
});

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
