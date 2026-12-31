import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";

/** @type {((args: any) => any) | null} */
let activeSubmitHandler = null;
/** @type {any} */
let lastActionResult = null;
/** @type {((next: any) => Promise<void>) | null} */
let updateFormProp = null;

vi.mock("$app/forms", () => ({
  enhance: (
    /** @type {HTMLFormElement} */ formEl,
    /** @type {any} */ submitFn,
  ) => {
    activeSubmitHandler = submitFn;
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
        update: async () => {
          if (updateFormProp && result?.data) {
            await updateFormProp(result.data);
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

describe("Patient booking 409 conflict revalidation on confirm (S3)", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    activeSubmitHandler = null;
    lastActionResult = null;
    updateFormProp = null;
    vi.restoreAllMocks();
  });

  it("clears the taken slot, refetches /api/appointments/availability, and focuses #form-alert when action returns plain success:false conflict", async () => {
    const user = userEvent.setup();

    lastActionResult = {
      type: "success",
      status: 200,
      data: {
        success: false,
        conflict: true,
        uncertain: false,
        error: "El odontólogo ya tiene un turno en esa fecha y hora",
        oldData: {
          patientId: "4",
          dentistId: "2",
          appointmentDate: "2026-12-28",
          appointmentTime: "10:00",
          description: "",
        },
      },
    };

    let taken = false;
    const fetchMock = vi.fn(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/appointments/availability")) {
        const free = taken ? [] : ["10:00"];
        taken = true;
        return new Response(JSON.stringify([...free, "10:30", "11:00"]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    globalThis.fetch = fetchMock;

    const baseData = /** @type {any} */ ({
      isPatient: true,
      patients: [],
      dentists: [
        {
          id: 2,
          firstName: "María",
          lastName: "González",
          specialties: [],
        },
      ],
      user: {
        id: 4,
        firstName: "Lucía",
        lastName: "Demo",
        email: "lucia@example.com",
        role: "PATIENT",
      },
      initialDentistId: "2",
      initialDate: "2026-12-28",
      fromCover: false,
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

    const { container, rerender } = render(AppointmentsAddPage, {
      props: {
        data: baseData,
        form: null,
      },
    });
    updateFormProp = async (nextForm) => {
      await rerender({ data: baseData, form: nextForm });
    };

    await user.click(screen.getByRole("radio", { name: /Control/ }));
    await waitFor(() =>
      expect(
        container.querySelector('input[name="timeChoice"][value="10:00"]'),
      ).not.toBeNull(),
    );
    const slot1000 = container.querySelector(
      'input[name="timeChoice"][value="10:00"]',
    );
    expect(slot1000).not.toBeNull();
    await user.click(/** @type {HTMLElement} */ (slot1000));
    expect(
      container.querySelector('input[name="appointmentTime"]'),
    ).toHaveValue("10:00");
    expect(activeSubmitHandler).toBeTypeOf("function");

    await user.click(screen.getByRole("button", { name: "Confirmar turno" }));

    await waitFor(() => {
      expect(
        container.querySelector('input[name="timeChoice"][value="10:00"]'),
      ).toBeNull();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(
        "/api/appointments/availability?dentistId=2&date=2026-12-28",
      ),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(
      container.querySelector('input[name="appointmentTime"]'),
    ).toHaveValue("");
    expect(container.querySelector("#form-alert")).toHaveFocus();
    expect(container.querySelector("#form-alert")).toHaveTextContent(
      "La lista de horarios libres ya está actualizada.",
    );
  });

  it("does not claim the list was updated when the refresh after a 409 fails", async () => {
    const user = userEvent.setup();

    lastActionResult = {
      type: "success",
      status: 200,
      data: {
        success: false,
        conflict: true,
        uncertain: false,
        error: "El odontólogo ya tiene un turno en esa fecha y hora",
        oldData: {
          patientId: "4",
          dentistId: "2",
          appointmentDate: "2026-12-28",
          appointmentTime: "10:00",
          description: "",
        },
      },
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(["10:00", "10:30", "11:00"])),
      )
      .mockResolvedValue(new Response("unavailable", { status: 503 }));
    globalThis.fetch = fetchMock;

    const baseData = /** @type {any} */ ({
      isPatient: true,
      patients: [],
      dentists: [
        {
          id: 2,
          firstName: "María",
          lastName: "González",
          specialties: [],
        },
      ],
      user: {
        id: 4,
        firstName: "Lucía",
        lastName: "Demo",
        email: "lucia@example.com",
        role: "PATIENT",
      },
      initialDentistId: "2",
      initialDate: "2026-12-28",
      fromCover: false,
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

    const { container, rerender } = render(AppointmentsAddPage, {
      props: {
        data: baseData,
        form: null,
      },
    });
    updateFormProp = async (nextForm) => {
      await rerender({ data: baseData, form: nextForm });
    };

    await user.click(screen.getByRole("radio", { name: /Control/ }));
    await waitFor(() =>
      expect(
        container.querySelector('input[name="timeChoice"][value="10:00"]'),
      ).not.toBeNull(),
    );
    const slot1000 = container.querySelector(
      'input[name="timeChoice"][value="10:00"]',
    );
    expect(slot1000).not.toBeNull();
    await user.click(/** @type {HTMLElement} */ (slot1000));
    expect(
      container.querySelector('input[name="appointmentTime"]'),
    ).toHaveValue("10:00");
    expect(activeSubmitHandler).toBeTypeOf("function");

    await user.click(screen.getByRole("button", { name: "Confirmar turno" }));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Reintentar" }),
      ).toBeInTheDocument();
    });
    const formAlert = container.querySelector("#form-alert");
    expect(formAlert).toHaveTextContent(
      "El odontólogo ya tiene un turno en esa fecha y hora",
    );
    expect(formAlert).not.toHaveTextContent("ya está actualizada");
    expect(formAlert).toHaveTextContent(
      "No pudimos actualizar la lista de horarios libres.",
    );
    expect(
      container.querySelector('input[name="appointmentTime"]'),
    ).toHaveValue("");
  });
});
