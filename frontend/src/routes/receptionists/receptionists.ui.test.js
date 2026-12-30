import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { tick } from "svelte";
import userEvent from "@testing-library/user-event";
import { beforeNavigate } from "$app/navigation";
import { enhance } from "$app/forms";
import { render, screen } from "@testing-library/svelte";
import ListPage from "./+page.svelte";
import AddPage from "./add/+page.svelte";

vi.mock("$app/navigation", () => ({ beforeNavigate: vi.fn() }));
vi.mock("$app/forms", () => ({ enhance: vi.fn(() => ({})) }));

/** @param {any} data */
function renderList(data) {
  return render(ListPage, {
    props: { data: /** @type {any} */ ({ user: { role: "ADMIN" }, ...data }) },
  });
}

describe("Receptionists screens", () => {
  it("lists accounts with a reset action and no edit or delete", () => {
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
      screen.getByRole("button", {
        name: "Generar contraseña nueva para Ana Ruiz",
      }),
    ).toHaveAttribute("type", "button");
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

  it("asks for name and email only, within the column lengths", () => {
    const { container } = render(AddPage, { props: { form: null } });
    for (const input of container.querySelectorAll("input")) {
      expect(input).toHaveAttribute("maxlength", "255");
    }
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

const CREATED = {
  created: true,
  temporaryPassword: "Temp-abc",
  createdEmail: "a@x.test",
  createdName: "Ana Ruiz",
};

/** Runs the guard the panel registered last; true when it blocked leaving. */
function leaveIsBlocked() {
  const cancel = vi.fn();
  const guard = vi.mocked(beforeNavigate).mock.lastCall?.[0];
  guard?.(/** @type {any} */ ({ cancel }));
  return cancel.mock.calls.length > 0;
}

/** @param {() => Promise<void>} writeText */
function userWithClipboard(writeText) {
  const user = userEvent.setup();
  vi.spyOn(navigator.clipboard, "writeText").mockImplementation(writeText);
  return user;
}

describe("Leaving while a temporary password is on screen", () => {
  beforeEach(() => vi.mocked(beforeNavigate).mockClear());
  afterEach(() => vi.restoreAllMocks());

  it("is allowed after a successful copy", async () => {
    const user = userWithClipboard(() => Promise.resolve());
    render(AddPage, { props: { form: /** @type {any} */ (CREATED) } });
    await user.click(screen.getByRole("button", { name: "Copiar clave" }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("Temp-abc");
    expect(leaveIsBlocked()).toBe(false);
  });

  it("is still blocked once when the clipboard fails", async () => {
    const user = userWithClipboard(() => Promise.reject(new Error("denied")));
    render(AddPage, { props: { form: /** @type {any} */ (CREATED) } });
    await user.click(screen.getByRole("button", { name: "Copiar clave" }));
    expect(await screen.findByText("No se pudo copiar")).toBeInTheDocument();
    expect(leaveIsBlocked()).toBe(true);
    await tick();
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Todavía no copiaste la clave temporal/,
    );
    expect(leaveIsBlocked()).toBe(false);
  });

  it("is blocked again for the next account after «Registrar otro»", async () => {
    const user = userWithClipboard(() => Promise.resolve());
    const { rerender } = render(AddPage, {
      props: { form: /** @type {any} */ (CREATED) },
    });
    await user.click(screen.getByRole("button", { name: "Copiar clave" }));
    await user.click(screen.getByRole("button", { name: "Registrar otro" }));
    expect(screen.queryByText("Temp-abc")).not.toBeInTheDocument();

    await rerender({
      form: /** @type {any} */ ({ ...CREATED, temporaryPassword: "Temp-def" }),
    });
    expect(screen.getByText("Temp-def")).toBeInTheDocument();
    expect(leaveIsBlocked()).toBe(true);
  });
});

const ANA = { id: 7, firstName: "Ana", lastName: "Ruiz", email: "a@x.test" };
const RESET = {
  reset: true,
  resetId: 7,
  temporaryPassword: "Temp-new",
  personName: "Ana Ruiz",
  personEmail: "a@x.test",
};
const RESET_BUTTON = "Generar contraseña nueva para Ana Ruiz";

describe("Receptionist password reset on the list", () => {
  beforeEach(() => {
    vi.mocked(beforeNavigate).mockClear();
    vi.mocked(enhance).mockClear();
    HTMLDialogElement.prototype.showModal ??= function showModal() {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close ??= function close() {
      this.removeAttribute("open");
    };
  });
  afterEach(() => vi.restoreAllMocks());

  it("asks for confirmation naming the person and returns focus on cancel", async () => {
    const user = userEvent.setup();
    const requestSubmit = vi
      .spyOn(HTMLFormElement.prototype, "requestSubmit")
      .mockImplementation(() => {});
    const { container } = renderList({ receptionists: [ANA] });

    await user.click(screen.getByRole("button", { name: RESET_BUTTON }));
    const dialog = /** @type {HTMLElement} */ (
      container.querySelector("dialog")
    );
    expect(dialog).toHaveAttribute("open");
    expect(dialog).toHaveTextContent("Ana Ruiz");
    expect(dialog).toHaveTextContent(
      /contraseña actual de Ana Ruiz deja de funcionar/,
    );
    expect(dialog).toHaveTextContent(/se cierran sus sesiones abiertas/);

    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(requestSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: RESET_BUTTON })).toHaveFocus();
  });

  /**
   * Confirms the dialog and runs the enhance callbacks with a chosen result.
   * @param {any} result
   * @param {{ leaveFirst?: boolean }} [options]
   */
  async function confirmWith(result, { leaveFirst = false } = {}) {
    const user = userEvent.setup();
    vi.spyOn(HTMLFormElement.prototype, "requestSubmit").mockImplementation(
      () => {},
    );
    const { unmount } = renderList({ receptionists: [ANA] });
    await user.click(screen.getByRole("button", { name: RESET_BUTTON }));
    await user.click(screen.getByRole("button", { name: "Generar" }));
    const submit = /** @type {any} */ (vi.mocked(enhance).mock.lastCall?.[1]);
    const after = await submit({ cancel: vi.fn() });
    const update = vi.fn();
    if (leaveFirst) unmount();
    await after({ result, update });
    await tick();
    return update;
  }

  it.each([
    ["a lost response", { type: "error", error: new TypeError("fetch") }],
    ["a non-action reply", { message: "Servicio no disponible" }],
  ])(
    "says it is unconfirmed and safe to repeat after %s",
    async (_n, result) => {
      const update = await confirmWith(result);
      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("Ana Ruiz");
      expect(alert).toHaveTextContent(/No pudimos confirmar/);
      expect(alert).toHaveTextContent(/generar otra sin problema/);
      expect(update).not.toHaveBeenCalled();
    },
  );

  it("shows a rejected reset naming the person", async () => {
    await confirmWith({
      type: "success",
      data: { success: false, error: "La cuenta cambió" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Ana Ruiz: La cuenta cambió",
    );
  });

  it("applies the action result without reloading the page data", async () => {
    const update = await confirmWith({ type: "success", data: RESET });
    expect(update).toHaveBeenCalledWith({
      reset: false,
      invalidateAll: false,
    });
  });

  it("drops a password that arrives after leaving the list", async () => {
    const update = await confirmWith(
      { type: "success", data: RESET },
      { leaveFirst: true },
    );
    expect(update).not.toHaveBeenCalled();
  });

  it("shows the password panel for the person and guards leaving it", async () => {
    const user = userEvent.setup();
    const { container } = render(ListPage, {
      props: {
        data: /** @type {any} */ ({ receptionists: [ANA] }),
        form: /** @type {any} */ (RESET),
      },
    });
    expect(screen.getByText("Temp-new")).toBeInTheDocument();
    expect(container).toHaveTextContent(
      "Contraseña nueva para Ana Ruiz (a@x.test)",
    );
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    for (const link of container.querySelectorAll("a")) {
      expect(link.getAttribute("href")).not.toContain("Temp-new");
    }

    await user.click(screen.getByRole("button", { name: "Volver al listado" }));
    expect(screen.getByText("Temp-new")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/Todavía no copiaste/);
    await user.click(screen.getByRole("button", { name: "Volver al listado" }));
    expect(screen.queryByText("Temp-new")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: RESET_BUTTON })).toHaveFocus();
  });
});
