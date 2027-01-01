import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";

/** @type {any} */
let actionResult = null;
/** @type {((data: any) => Promise<void>) | null} */
let applyForm = null;
const submits = vi.fn();
const updates = vi.fn();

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
        cancel: () => (cancelled = true),
      });
      if (cancelled || typeof callback !== "function") return;
      submits();
      await callback({
        result: actionResult,
        update: async (/** @type {any} */ options) => {
          updates(options);
          if (actionResult.data) await applyForm?.(actionResult.data);
        },
      });
    };
    formEl.addEventListener("submit", onSubmit);
    return { destroy: () => formEl.removeEventListener("submit", onSubmit) };
  },
}));

import AppointmentsAddPage from "./+page.svelte";

const data = /** @type {any} */ ({
  isPatient: true,
  patients: [],
  dentists: [
    { id: 2, firstName: "María", lastName: "González", specialties: [] },
  ],
  user: { id: 4, firstName: "Lucía", role: "PATIENT" },
  initialDentistId: "2",
  initialDate: "2026-12-28",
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

async function submitBooking() {
  const user = userEvent.setup();
  const view = render(AppointmentsAddPage, { props: { data, form: null } });
  applyForm = async (form) => {
    await view.rerender({ data, form });
  };
  await user.click(screen.getByRole("radio", { name: /Control/ }));
  await waitFor(() =>
    expect(view.container.querySelector('input[value="10:00"]')).not.toBeNull(),
  );
  await user.click(
    /** @type {HTMLElement} */ (
      view.container.querySelector('input[value="10:00"]')
    ),
  );
  await user.click(screen.getByRole("button", { name: "Confirmar turno" }));
  return { ...view, user };
}

describe("Patient booking with an uncertain result (S1)", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(["10:00", "10:30"]))),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    actionResult = null;
    applyForm = null;
    vi.clearAllMocks();
  });

  it.each([
    [
      "the action reports an uncertain outcome",
      {
        type: "success",
        status: 200,
        data: { success: false, uncertain: true, error: "Sin confirmación" },
      },
    ],
    [
      "the browser loses the response",
      { type: "error", error: { message: "Failed to fetch" } },
    ],
  ])("blocks a second submission when %s", async (_name, result) => {
    actionResult = result;
    const { container, user } = await submitBooking();
    const formAlert = /** @type {HTMLElement} */ (
      container.querySelector("#form-alert")
    );

    await waitFor(() => expect(formAlert).toHaveFocus());
    expect(formAlert).toHaveTextContent("No sabemos si el turno se guardó");
    expect(
      screen.getByRole("link", { name: "Revisar Mis turnos" }),
    ).toHaveAttribute("href", "/appointments");

    await user.click(
      /** @type {HTMLElement} */ (
        container.querySelector('input[value="10:30"]')
      ),
    );
    expect(
      screen.getByRole("button", { name: "Confirmar turno" }),
    ).toBeDisabled();
    /** @type {HTMLFormElement} */ (
      container.querySelector("form")
    ).requestSubmit();
    await Promise.resolve();
    expect(submits).toHaveBeenCalledTimes(1);
    // Refreshing the load functions could replace the warning with an error page.
    if (result.type === "error") expect(updates).not.toHaveBeenCalled();
    else {
      expect(updates).toHaveBeenCalledWith({ reset: false, refreshAll: false });
    }
  });

  it("starts locked when the server renders an uncertain result", () => {
    render(AppointmentsAddPage, {
      props: {
        data,
        form: /** @type {any} */ ({ success: false, uncertain: true }),
      },
    });
    expect(
      screen.getByRole("button", { name: "Confirmar turno" }),
    ).toBeDisabled();
  });
});
