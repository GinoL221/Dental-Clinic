import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import ConfirmDialog from "./ConfirmDialog.svelte";

describe("ConfirmDialog", () => {
  /** @type {import('vitest').MockInstance} */
  let showModalSpy;
  /** @type {import('vitest').MockInstance} */
  let closeSpy;

  beforeEach(() => {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal() {
        this.setAttribute("open", "");
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function close() {
        this.removeAttribute("open");
      };
    }
    showModalSpy = vi
      .spyOn(HTMLDialogElement.prototype, "showModal")
      .mockImplementation(
        /** @this {HTMLDialogElement} */ function showModal() {
          this.setAttribute("open", "");
        },
      );
    closeSpy = vi
      .spyOn(HTMLDialogElement.prototype, "close")
      .mockImplementation(
        /** @this {HTMLDialogElement} */ function close() {
          this.removeAttribute("open");
        },
      );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders a closed native dialog without redundant ARIA when open is false", () => {
    const { container } = render(ConfirmDialog, {
      props: { open: false, title: "Eliminar", message: "¿Seguro?" },
    });

    const dialog = container.querySelector("dialog.confirm-dialog");
    expect(dialog).not.toBeNull();
    expect(dialog).not.toHaveAttribute("open");
    expect(dialog).not.toHaveAttribute("role");
    expect(dialog).not.toHaveAttribute("aria-modal");
    expect(showModalSpy).not.toHaveBeenCalled();
  });

  it("opens via showModal, renders labels, focuses cancel button, and closes on open=false", async () => {
    const { container, rerender } = render(ConfirmDialog, {
      props: {
        open: true,
        title: "Eliminar turno",
        message: "Esta acción no se puede deshacer.",
        confirmLabel: "Sí, eliminar",
        cancelLabel: "Volver",
      },
    });

    const dialog = /** @type {HTMLDialogElement} */ (
      container.querySelector("dialog.confirm-dialog")
    );
    expect(showModalSpy).toHaveBeenCalledTimes(1);
    expect(dialog).toHaveAttribute("open");
    expect(dialog).toHaveAttribute("aria-labelledby", "confirm-dialog-title");
    expect(dialog).toHaveAttribute(
      "aria-describedby",
      "confirm-dialog-message",
    );
    expect(screen.getByText("Eliminar turno")).toBeInTheDocument();
    expect(
      screen.getByText("Esta acción no se puede deshacer."),
    ).toBeInTheDocument();

    const cancelBtn = screen.getByRole("button", { name: "Volver" });
    await vi.waitFor(() => {
      expect(cancelBtn).toHaveFocus();
    });

    await rerender({ open: false });
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(dialog).not.toHaveAttribute("open");
  });

  it("emits confirm and cancel via buttons, native cancel event, and outside pointer click fallback", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    const { container } = render(ConfirmDialog, {
      props: { open: true, title: "Confirmar", message: "Detalle" },
      events: { confirm: onConfirm, cancel: onCancel },
    });

    const dialog = /** @type {HTMLDialogElement} */ (
      container.querySelector("dialog.confirm-dialog")
    );
    vi.spyOn(dialog, "getBoundingClientRect").mockReturnValue(
      /** @type {DOMRect} */ ({
        left: 100,
        right: 400,
        top: 100,
        bottom: 300,
        width: 300,
        height: 200,
        x: 100,
        y: 100,
        toJSON: () => ({}),
      }),
    );

    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    // Native Escape fires cancel on <dialog>
    const cancelEvt = new Event("cancel", { cancelable: true });
    await fireEvent(dialog, cancelEvt);
    expect(cancelEvt.defaultPrevented).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(2);

    // Pointer press inside + release outside (text selection drag) must NOT dismiss
    await fireEvent.pointerDown(dialog, { clientX: 200, clientY: 200 });
    await fireEvent.pointerUp(dialog, { clientX: 20, clientY: 20 });
    expect(onCancel).toHaveBeenCalledTimes(2);

    // Pointer press and release outside dismisses via light-dismiss fallback
    await fireEvent.pointerDown(dialog, { clientX: 20, clientY: 20 });
    await fireEvent.pointerUp(dialog, { clientX: 20, clientY: 20 });
    expect(onCancel).toHaveBeenCalledTimes(3);
  });

  it("resets returnValue, emits cancel, and allows reopening after an external native close event", async () => {
    const onCancel = vi.fn();
    const { container, rerender } = render(ConfirmDialog, {
      props: { open: true, title: "Confirmar", message: "Detalle" },
      events: { cancel: onCancel },
    });

    const dialog = /** @type {HTMLDialogElement} */ (
      container.querySelector("dialog.confirm-dialog")
    );
    expect(showModalSpy).toHaveBeenCalledTimes(1);

    dialog.returnValue = "cancel";
    dialog.removeAttribute("open");
    await fireEvent(dialog, new Event("close"));

    expect(dialog.returnValue).toBe("");
    expect(onCancel).toHaveBeenCalledTimes(1);

    await rerender({ open: false });
    await rerender({ open: true });

    expect(showModalSpy).toHaveBeenCalledTimes(2);
    expect(dialog).toHaveAttribute("open");
  });

  it("disables buttons and ignores confirm, cancel, native cancel event, and outside clicks when busy", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    const { container } = render(ConfirmDialog, {
      props: { open: true, busy: true, title: "Procesando", message: "Espere" },
      events: { confirm: onConfirm, cancel: onCancel },
    });

    const dialog = /** @type {HTMLDialogElement} */ (
      container.querySelector("dialog.confirm-dialog")
    );
    vi.spyOn(dialog, "getBoundingClientRect").mockReturnValue(
      /** @type {DOMRect} */ ({
        left: 100,
        right: 400,
        top: 100,
        bottom: 300,
        width: 300,
        height: 200,
        x: 100,
        y: 100,
        toJSON: () => ({}),
      }),
    );

    const cancelBtn = screen.getByRole("button", { name: "Cancelar" });
    const confirmBtn = screen.getByRole("button", { name: "Confirmar" });

    expect(cancelBtn).toBeDisabled();
    expect(confirmBtn).toBeDisabled();

    await user.click(confirmBtn);
    const cancelEvt = new Event("cancel", { cancelable: true });
    await fireEvent(dialog, cancelEvt);
    expect(cancelEvt.defaultPrevented).toBe(true);

    await fireEvent.pointerDown(dialog, { clientX: 20, clientY: 20 });
    await fireEvent.pointerUp(dialog, { clientX: 20, clientY: 20 });

    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("renders primary button styling when variant is primary and danger by default, and closes on unmount", () => {
    const { unmount } = render(ConfirmDialog, {
      props: {
        open: true,
        variant: "primary",
        title: "Cambiar estado",
        message: "¿Confirmar?",
      },
    });
    expect(screen.getByRole("button", { name: "Confirmar" })).toHaveClass(
      "btn-primary",
    );
    unmount();
    expect(closeSpy).toHaveBeenCalledTimes(1);

    render(ConfirmDialog, {
      props: {
        open: true,
        title: "Eliminar",
        message: "¿Seguro?",
      },
    });
    expect(screen.getByRole("button", { name: "Confirmar" })).toHaveClass(
      "btn-danger",
    );
  });
});
