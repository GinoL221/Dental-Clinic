import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/svelte";
import DentistCancelDialog from "./DentistCancelDialog.svelte";

const sampleAppointment = {
  id: 77,
  date: "2026-12-28",
  time: "10:30",
  patientName: "Juan Pérez",
};

describe("DentistCancelDialog", () => {
  /** @type {import('vitest').MockInstance} */
  let showModalSpy;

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
    vi.spyOn(HTMLDialogElement.prototype, "close").mockImplementation(
      /** @this {HTMLDialogElement} */ function close() {
        this.removeAttribute("open");
      },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens via showModal, focuses Mantener turno, and submits id with status=CANCELLED", async () => {
    const { container, rerender } = render(DentistCancelDialog, {
      props: { appointment: null },
    });

    const dialog = container.querySelector("dialog.dentist-dialog");
    expect(dialog).not.toBeNull();
    expect(showModalSpy).not.toHaveBeenCalled();

    await rerender({ appointment: sampleAppointment });

    expect(showModalSpy).toHaveBeenCalledTimes(1);
    expect(dialog).toHaveAttribute("open");
    expect(
      container.querySelector('input[type="hidden"][name="id"]'),
    ).toHaveValue("77");
    expect(
      container.querySelector('input[type="hidden"][name="status"]'),
    ).toHaveValue("CANCELLED");

    const keepBtn = screen.getByRole("button", { name: "Mantener turno" });
    await vi.waitFor(() => {
      expect(keepBtn).toHaveFocus();
    });
  });

  it("clears returnValue, invokes onClose, and allows reopening after an external native close event", async () => {
    const onClose = vi.fn();
    const { container, rerender } = render(DentistCancelDialog, {
      props: { appointment: sampleAppointment, onClose },
    });

    const dialog = /** @type {HTMLDialogElement} */ (
      container.querySelector("dialog.dentist-dialog")
    );
    expect(showModalSpy).toHaveBeenCalledTimes(1);

    dialog.returnValue = "cancel";
    dialog.removeAttribute("open");
    await fireEvent(dialog, new Event("close"));

    expect(dialog.returnValue).toBe("");
    expect(onClose).toHaveBeenCalledTimes(1);

    await rerender({ appointment: null, onClose });
    await rerender({ appointment: sampleAppointment, onClose });

    expect(showModalSpy).toHaveBeenCalledTimes(2);
    expect(dialog).toHaveAttribute("open");
  });
});
