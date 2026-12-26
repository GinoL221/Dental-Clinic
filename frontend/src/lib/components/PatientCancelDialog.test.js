import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import PatientCancelDialog from "./PatientCancelDialog.svelte";

const sampleAppointment = {
  id: 42,
  date: "2026-12-28",
  time: "10:30",
  dentistName: "Dr/a. Martina Ejemplo",
};

describe("PatientCancelDialog", () => {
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

  it("uses a native modal dialog without role='dialog' or aria-modal and opens when appointment is set", async () => {
    const { container, rerender } = render(PatientCancelDialog, {
      props: {
        appointment: null,
      },
    });

    const dialog = container.querySelector("dialog.patient-dialog");
    expect(dialog).not.toBeNull();
    expect(dialog).not.toHaveAttribute("role");
    expect(dialog).not.toHaveAttribute("aria-modal");
    expect(showModalSpy).not.toHaveBeenCalled();

    await rerender({ appointment: sampleAppointment });

    expect(showModalSpy).toHaveBeenCalledTimes(1);
    expect(dialog).toHaveAttribute("open");
    expect(
      screen.getByRole("heading", { level: 2, name: "¿Cancelar este turno?" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Dr\/a\. Martina Ejemplo/)).toBeInTheDocument();
    expect(screen.getByText(/lunes 28 de diciembre/)).toBeInTheDocument();
    expect(screen.getByText(/10:30/)).toBeInTheDocument();

    const hiddenId = container.querySelector('input[type="hidden"][name="id"]');
    expect(hiddenId).toHaveValue("42");

    const keepBtn = screen.getByRole("button", { name: "Mantener turno" });
    await vi.waitFor(() => {
      expect(keepBtn).toHaveFocus();
    });

    await rerender({ appointment: null });
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it("calls onClose when clicking Mantener turno", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(PatientCancelDialog, {
      props: {
        appointment: sampleAppointment,
        onClose,
      },
    });

    await user.click(screen.getByRole("button", { name: "Mantener turno" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("calls onClose on native cancel event when not busy and blocks it when busy", async () => {
    const onClose = vi.fn();

    const { container, rerender } = render(PatientCancelDialog, {
      props: {
        appointment: sampleAppointment,
        busy: false,
        onClose,
      },
    });

    const dialog = container.querySelector("dialog.patient-dialog");
    expect(dialog).not.toBeNull();

    if (dialog) {
      await fireEvent(dialog, new Event("cancel", { cancelable: true }));
    }
    expect(onClose).toHaveBeenCalledTimes(1);

    await rerender({ busy: true });
    const cancelEvent = new Event("cancel", { cancelable: true });
    if (dialog) {
      await fireEvent(dialog, cancelEvent);
    }
    expect(cancelEvent.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("disables buttons and displays 'Cancelando…' when busy", () => {
    render(PatientCancelDialog, {
      props: {
        appointment: sampleAppointment,
        busy: true,
        action: "/mis-turnos?/cancel",
      },
    });

    const keepBtn = screen.getByRole("button", { name: "Mantener turno" });
    const confirmBtn = screen.getByRole("button", { name: "Cancelando…" });

    expect(keepBtn).toBeDisabled();
    expect(confirmBtn).toBeDisabled();
    expect(confirmBtn).toHaveAttribute("type", "submit");
    expect(confirmBtn).toHaveClass("btn-danger");
    expect(confirmBtn.closest("form")).toHaveAttribute(
      "action",
      "/mis-turnos?/cancel",
    );
  });
});
