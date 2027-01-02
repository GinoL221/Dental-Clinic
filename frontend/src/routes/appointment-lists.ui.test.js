import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import AppointmentsPage from "./appointments/+page.svelte";
import DashboardPage from "./dashboard/+page.svelte";
import HomePage from "./+page.svelte";
import PatientCancelDialog from "#lib/components/PatientCancelDialog.svelte";
import DentistCancelDialog from "#lib/components/DentistCancelDialog.svelte";

vi.mock("$app/forms", () => ({
  enhance: () => ({}),
  deserialize: vi.fn(),
}));
vi.mock("$app/navigation", () => ({
  goto: vi.fn(),
  invalidateAll: vi.fn(),
}));
vi.mock("$app/state", () => ({
  page: { url: new URL("http://localhost/") },
}));

const PATIENT = { id: 4, firstName: "Ana", lastName: "Paz" };
const DENTIST = { id: 2, firstName: "María", lastName: "González" };

/** A 45-minute appointment and one from before treatments. */
const rows = (
  /** @type {Record<string, any>} */ first = {},
  /** @type {Record<string, any>} */ second = {},
) => [
  {
    id: 1,
    patientId: 4,
    dentistId: 2,
    date: "2030-07-08",
    time: "10:00",
    status: "SCHEDULED",
    description: "",
    treatmentId: 7,
    treatmentName: "Limpieza",
    durationMinutes: 45,
    ...first,
  },
  {
    id: 2,
    patientId: 4,
    dentistId: 2,
    date: "2030-07-08",
    time: "11:00",
    status: "SCHEDULED",
    description: "",
    treatmentId: null,
    treatmentName: null,
    durationMinutes: 30,
    ...second,
  },
];

const EXPECTED = [
  "Limpieza",
  "10:00–10:45",
  "Sin prestación registrada",
  "11:00–11:30",
];

/** @param {Element} element */
function expectBoth(element) {
  for (const text of EXPECTED) expect(element).toHaveTextContent(text);
}

/** @param {any} Component @param {Record<string, any>} data */
const show = (Component, data) =>
  render(Component, {
    props: {
      data: /** @type {any} */ ({
        clinicNowIso: "2030-07-08T11:00:00.000Z",
        patients: [PATIENT],
        dentists: [DENTIST],
        ...data,
      }),
      form: null,
    },
  });

const as = (/** @type {string} */ role) => ({
  id: role === "DENTIST" ? 2 : role === "PATIENT" ? 4 : 1,
  role,
  firstName: "Ana",
});

describe("patient cancellation cutoff", () => {
  it.each([
    ["home", HomePage, { isPatientHome: true }],
    ["appointments", AppointmentsPage, {}],
  ])(
    "keeps the upcoming appointment on %s without offering cancellation within the hour",
    (_name, Page, extra) => {
      const { container } = show(Page, {
        ...extra,
        user: as("PATIENT"),
        clinicNowIso: "2030-07-08T12:30:00.000Z",
        appointments: [rows()[0]],
      });
      expect(container).toHaveTextContent("Limpieza");
      expect(container).toHaveTextContent(
        "Falta menos de una hora: para cancelarlo, comunicate con la clínica.",
      );
      expect(
        screen.queryByRole("button", { name: /^Cancelar turno/ }),
      ).not.toBeInTheDocument();
      if (_name === "appointments") {
        expect(container.querySelector(".patient-tickets")).toHaveTextContent(
          "Limpieza",
        );
      }
    },
  );

  it.each([
    ["home", HomePage, { isPatientHome: true }],
    ["appointments", AppointmentsPage, {}],
  ])(
    "uses refreshed loader time after a cancellation conflict on %s",
    async (_name, Page, extra) => {
      // Exactly at the limit: with the real clock one more millisecond expires it.
      vi.useFakeTimers();
      try {
        const data = {
          ...extra,
          user: as("PATIENT"),
          patients: [PATIENT],
          dentists: [DENTIST],
          clinicNowIso: "2030-07-08T12:00:00.000Z",
          appointments: [rows()[0]],
        };
        const view = render(/** @type {any} */ (Page), {
          props: { data, form: null },
        });
        expect(
          screen.getByRole("button", { name: /^Cancelar turno/ }),
        ).toBeInTheDocument();
        await view.rerender({
          data: { ...data, clinicNowIso: "2030-07-08T12:00:00.001Z" },
          form: {
            cancelError:
              "Falta menos de una hora para el turno: ya no podés cancelarlo desde la web. Comunicate con la clínica.",
            cancelConflict: true,
          },
        });
        expect(screen.getByRole("alert")).toHaveTextContent(
          "ya no podés cancelarlo desde la web",
        );
        expect(
          screen.queryByRole("button", { name: /^Cancelar turno/ }),
        ).not.toBeInTheDocument();
        expect(view.container).toHaveTextContent(
          "Falta menos de una hora: para cancelarlo, comunicate con la clínica.",
        );
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it.each([
    ["home", HomePage, { isPatientHome: true }],
    ["appointments", AppointmentsPage, {}],
  ])(
    "expires cancellation without a reload on %s",
    async (_name, Page, extra) => {
      vi.useFakeTimers();
      try {
        show(Page, {
          ...extra,
          user: as("PATIENT"),
          clinicNowIso: "2030-07-08T11:59:59.000Z",
          appointments: [rows()[0]],
        });
        await vi.advanceTimersByTimeAsync(1000);
        const button = { name: /^Cancelar turno/ };
        expect(screen.getByRole("button", button)).toBeInTheDocument();
        await vi.advanceTimersByTimeAsync(1);
        expect(screen.queryByRole("button", button)).not.toBeInTheDocument();
        expect(
          screen.getByText(
            "Falta menos de una hora: para cancelarlo, comunicate con la clínica.",
          ),
        ).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it("expires cancellation when a locked phone comes back after the cutoff", async () => {
    vi.useFakeTimers();
    try {
      show(AppointmentsPage, {
        user: as("PATIENT"),
        clinicNowIso: "2030-07-08T11:00:00.000Z",
        appointments: [rows()[0]],
      });
      vi.setSystemTime(Date.now() + 2 * 60 * 60 * 1000);
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
      expect(
        screen.queryByRole("button", { name: /^Cancelar turno/ }),
      ).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["home", HomePage, { isPatientHome: true }],
    ["appointments", AppointmentsPage, {}],
  ])("offers cancellation at exactly one hour on %s", (_name, Page, extra) => {
    show(Page, {
      ...extra,
      user: as("PATIENT"),
      clinicNowIso: "2030-07-08T12:00:00.000Z",
      appointments: [rows()[0]],
    });
    expect(
      screen.getByRole("button", { name: /^Cancelar turno/ }),
    ).toBeInTheDocument();
  });
});

describe("Treatment and time range in every list", () => {
  it.each(["ADMIN", "DENTIST", "PATIENT"])("appointments for %s", (role) => {
    const { container } = show(AppointmentsPage, {
      user: as(role),
      appointments: rows(),
    });
    expectBoth(container);
  });

  it("patient history", () => {
    const { container } = show(AppointmentsPage, {
      user: as("PATIENT"),
      appointments: rows({ status: "COMPLETED" }, { status: "CANCELLED" }),
    });
    expectBoth(
      /** @type {Element} */ (container.querySelector(".patient-past")),
    );
  });

  it("patient home, next and following", () => {
    const { container } = show(HomePage, {
      isPatientHome: true,
      user: as("PATIENT"),
      appointments: rows(),
    });
    expectBoth(container);
  });

  it("dentist home, spotlight and rest of the day", () => {
    const { container } = show(HomePage, {
      isDentistHome: true,
      user: as("DENTIST"),
      appointments: rows(),
    });
    expectBoth(container);
  });

  it("dentist home, appointment left open another day", () => {
    const { container } = show(HomePage, {
      isDentistHome: true,
      user: as("DENTIST"),
      appointments: rows({ status: "IN_PROGRESS", date: "2030-07-05" }),
    });
    const alert = /** @type {Element} */ (
      container.querySelector(".dentist-lingering-alert")
    );
    expect(alert).toHaveTextContent("10:00–10:45");
    expect(alert).toHaveTextContent("Limpieza");
  });

  it("administration dashboard, with the conflicting appointment", () => {
    const upcoming = rows({ status: "IN_PROGRESS" }).map((row) => ({
      ...row,
      patientName: "Ana Paz",
      dentistName: "María González",
    }));
    const { container } = show(DashboardPage, {
      user: as("ADMIN"),
      filters: {},
      snapshot: {
        totalAppointments: 2,
        upcomingAppointments: upcoming,
        inProgressByDentist: [
          {
            appointmentId: 1,
            dentistId: 2,
            patientName: "Ana Paz",
            date: "2030-07-08",
            time: "10:00",
            treatmentName: "Limpieza",
            durationMinutes: 45,
          },
        ],
      },
    });
    expectBoth(container);
    expect(
      container.querySelector(".admin-upcoming-conflict"),
    ).toHaveTextContent("En curso con Ana Paz (10:00–10:45, Limpieza)");
  });

  it.each([
    ["patient", PatientCancelDialog],
    ["dentist", DentistCancelDialog],
  ])("%s cancel dialog", (_role, Dialog) => {
    for (const [appointment, range, treatment] of [
      [rows()[0], "10:00–10:45", "Limpieza"],
      [rows()[1], "11:00–11:30", "Sin prestación registrada"],
    ]) {
      const { container, unmount } = render(/** @type {any} */ (Dialog), {
        props: { appointment: /** @type {any} */ (appointment) },
      });
      expect(container).toHaveTextContent(String(range));
      expect(container).toHaveTextContent(String(treatment));
      unmount();
    }
  });

  it.each([
    ["patient", "PATIENT", AppointmentsPage, {}],
    ["patient home", "PATIENT", HomePage, { isPatientHome: true }],
    ["dentist agenda", "DENTIST", AppointmentsPage, {}],
    ["dentist home", "DENTIST", HomePage, { isDentistHome: true }],
  ])("hands them to the %s cancel dialog", async (_name, role, page, extra) => {
    const user = userEvent.setup();
    const { container } = show(page, {
      ...extra,
      user: as(role),
      appointments: rows(),
    });
    await user.click(
      screen.getAllByRole("button", { name: /^Cancelar turno/ })[0],
    );
    const dialog = /** @type {Element} */ (container.querySelector("dialog"));
    expect(dialog).toHaveTextContent("10:00–10:45");
    expect(dialog).toHaveTextContent("Limpieza");
  });

  it("names them when administration deletes or cancels", async () => {
    const user = userEvent.setup();
    const list = show(AppointmentsPage, {
      user: as("ADMIN"),
      appointments: rows(),
    });
    await user.click(
      screen.getAllByRole("button", { name: /^Eliminar turno/ })[0],
    );
    expect(list.container.querySelector("dialog")).toHaveTextContent(
      "el turno de Ana Paz (08/07/2030, 10:00–10:45, Limpieza)",
    );
    list.unmount();

    const board = show(DashboardPage, {
      user: as("ADMIN"),
      filters: {},
      snapshot: {
        totalAppointments: 1,
        upcomingAppointments: [{ ...rows()[0], patientName: "Ana Paz" }],
      },
    });
    await user.click(screen.getByRole("button", { name: /^Cancelar/ }));
    expect(board.container.querySelector("dialog")).toHaveTextContent(
      "el turno de Ana Paz (10:00–10:45, Limpieza)",
    );
  });
});

describe("Home text about the schedule", () => {
  it("does not promise half-hour appointments", () => {
    const { container } = show(HomePage, {});
    expect(container).not.toHaveTextContent("Turnos de 30 minutos");
    expect(container).not.toHaveTextContent("17:30");
    expect(container).toHaveTextContent(
      "La duración depende de la prestación y los turnos empiezan cada 15 minutos.",
    );
    expect(container).toHaveTextContent(
      "Elegí qué necesitás, con quién, día y hora",
    );
  });
});
