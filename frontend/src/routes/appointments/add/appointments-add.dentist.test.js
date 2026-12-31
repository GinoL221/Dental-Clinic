import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";

/** @type {any} */
let lastActionResult = null;
/** @type {((next: any) => Promise<void>) | null} */
let updateFormProp = null;

vi.mock("$app/forms", () => ({
  enhance: (
    /** @type {HTMLFormElement} */ formEl,
    /** @type {any} */ submitFn,
  ) => {
    /** @param {SubmitEvent} event */
    const onSubmit = async (event) => {
      event.preventDefault();
      let cancelled = false;
      const callback = await submitFn?.({
        formElement: formEl,
        formData: new FormData(formEl),
        cancel: () => {
          cancelled = true;
        },
      });
      if (cancelled || typeof callback !== "function") return;
      const result = lastActionResult;
      await callback({
        result,
        /** @param {{ reset?: boolean }} [options] */
        update: async (options) => {
          if (updateFormProp && result?.data) {
            await updateFormProp(result.data);
          }
          // Mirrors SvelteKit runtime: default reset is true on result.type === "success".
          if (result?.type === "success" && (options?.reset ?? true)) {
            HTMLFormElement.prototype.reset.call(formEl);
          }
        },
      });
    };
    formEl.addEventListener("submit", onSubmit);
    return {
      destroy() {
        formEl.removeEventListener("submit", onSubmit);
      },
    };
  },
}));

import AppointmentsAddPage from "./+page.svelte";

describe("Dentist /appointments/add locked dentistId after failed submit (JD-01)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    lastActionResult = null;
    updateFormProp = null;
    vi.restoreAllMocks();
  });

  const baseData = /** @type {any} */ ({
    isPatient: false,
    patients: [
      {
        id: 1,
        firstName: "Juan",
        lastName: "Pérez",
        email: "juan@example.com",
      },
    ],
    dentists: [
      {
        id: 1,
        firstName: "Carlos",
        lastName: "Pérez",
        registrationNumber: "MAT-1001",
        specialties: [],
      },
      {
        id: 2,
        firstName: "María",
        lastName: "González",
        registrationNumber: "MAT-2002",
        specialties: [],
      },
    ],
    user: {
      id: 2,
      firstName: "María",
      lastName: "González",
      email: "dentist@dentalclinic.com",
      role: "DENTIST",
    },
    initialDentistId: "2",
    treatments: [
      {
        id: 1,
        name: "Control",
        specialty: { id: 2, name: "Clínica" },
        durations: [30],
        dentists: [{ id: 2, firstName: "María", lastName: "González" }],
      },
    ],
    treatmentsError: "",
    clinicNowIso: "2026-12-25T13:00:00.000Z",
  });

  it("keeps #dentistId and hidden mirror locked to '2' (not dentists[0]) after a { success: false } response", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(["10:00"]))),
    );

    lastActionResult = {
      type: "success",
      status: 200,
      data: {
        success: false,
        error: "Ese horario ya está ocupado.",
        oldData: {
          patientId: "1",
          dentistId: "2",
          appointmentDate: "2026-12-28",
          appointmentTime: "10:00",
          description: "Control",
        },
      },
    };

    const { container, rerender } = render(AppointmentsAddPage, {
      props: { data: baseData, form: null },
    });
    updateFormProp = async (nextForm) => {
      await rerender({ data: baseData, form: nextForm });
    };

    const dentistSelect = /** @type {HTMLSelectElement} */ (
      container.querySelector("#dentistId")
    );
    const hiddenDentist = /** @type {HTMLInputElement} */ (
      container.querySelector('input[type="hidden"][name="dentistId"]')
    );
    const patientSelect = /** @type {HTMLSelectElement} */ (
      container.querySelector("#patientSelect")
    );

    expect(dentistSelect).toBeDisabled();
    expect(dentistSelect).toHaveValue("2");
    expect(hiddenDentist).toHaveValue("2");

    await user.selectOptions(patientSelect, "1");
    await user.selectOptions(screen.getByLabelText(/^Prestación/), "1");
    await user.type(
      /** @type {HTMLElement} */ (container.querySelector("#appointmentDate")),
      "2026-12-28",
    );
    await user.type(
      /** @type {HTMLElement} */ (container.querySelector("#appointmentTime")),
      "10:00",
    );
    await user.click(screen.getByRole("button", { name: "Programar Turno" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Ese horario ya está ocupado.",
      );
    });

    expect(dentistSelect).toBeDisabled();
    expect(dentistSelect).toHaveValue("2");
    expect(hiddenDentist).toHaveValue("2");
    expect(patientSelect).toHaveValue("1");
  });

  it("keeps #dentistId locked to the authenticated dentist even if form.oldData carries another dentistId", async () => {
    const { container, rerender } = render(AppointmentsAddPage, {
      props: { data: baseData, form: null },
    });

    await rerender({
      data: baseData,
      form: /** @type {any} */ ({
        success: false,
        error: "Error de validación.",
        oldData: {
          patientId: "1",
          dentistId: "1",
          appointmentDate: "2026-12-28",
          appointmentTime: "10:00",
          description: "Control",
        },
      }),
    });

    expect(container.querySelector("#dentistId")).toBeDisabled();
    expect(container.querySelector("#dentistId")).toHaveValue("2");
    expect(
      container.querySelector('input[type="hidden"][name="dentistId"]'),
    ).toHaveValue("2");
    expect(container.querySelector("#patientSelect")).toHaveValue("1");
  });

  it("loads available slots for DENTIST and fills #appointmentTime when clicking a slot chip", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ["09:00", "09:30", "14:00"],
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(AppointmentsAddPage, {
      props: { data: baseData, form: null },
    });

    await user.selectOptions(
      /** @type {HTMLSelectElement} */ (
        container.querySelector("#patientSelect")
      ),
      "1",
    );
    await user.selectOptions(screen.getByLabelText(/^Prestación/), "1");
    await user.type(
      /** @type {HTMLElement} */ (container.querySelector("#appointmentDate")),
      "2026-12-28",
    );

    const slotBtn = await screen.findByRole("button", { name: "09:30–10:00" });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/appointments/availability?dentistId=2&date=2026-12-28&treatmentId=1&durationMinutes=30&patientId=1",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    await user.click(slotBtn);
    expect(container.querySelector("#appointmentTime")).toHaveValue("09:30");
    expect(slotBtn).toHaveAttribute("aria-pressed", "true");
    await fireEvent.input(
      /** @type {HTMLElement} */ (container.querySelector("#appointmentTime")),
      { target: { value: "10:10" } },
    );
    expect(container.querySelector("#appointmentTime")).toBeInvalid();
    vi.unstubAllGlobals();
  });
});
