import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import * as api from "#lib/api.js";
import { createMockEvent } from "../../../test/mockFactory.js";
import { actions, load } from "./[id]/book/+page.server.js";
import Page from "./[id]/book/+page.svelte";

vi.mock("#lib/api.js", async (importOriginal) => {
  const actual = /** @type {typeof import('#lib/api.js')} */ (
    await importOriginal()
  );
  return { ...actual, apiFetch: vi.fn() };
});
vi.mock("$app/forms", () => ({ enhance: () => ({}) }));
vi.mock("$app/navigation", () => ({
  beforeNavigate: vi.fn(),
  invalidateAll: vi.fn(),
}));

const EVA = { id: 3, firstName: "Eva", lastName: "Ruiz" };
const ADA = { id: 4, firstName: "Ada", lastName: "Zárate" };
const TREATMENTS = [
  {
    id: 1,
    name: "Limpieza",
    specialty: { id: 1, name: "General" },
    durationMinutes: 45,
    dentists: [EVA, ADA],
  },
];
const PATIENT = {
  firstName: "Ana",
  lastName: "Paz",
  identifiedUntil: "10:30",
  secondsLeft: 1800,
  appointments: [],
};
const SLOTS = {
  durationMinutes: 45,
  searchedUntil: "2099-02-04",
  options: [
    {
      date: "2099-01-05",
      time: "10:00",
      lateNotice: true,
      dentists: [EVA, ADA],
    },
    { date: "2099-01-05", time: "10:15", lateNotice: false, dentists: [ADA] },
  ],
};

/** @param {any} [options] */
function eventFor({ role = "RECEPTIONIST", query = "", fields = {} } = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    data.set(key, String(value));
  }
  return /** @type {any} */ (
    createMockEvent({
      url: new URL(`http://localhost/reception/patients/7/book${query}`),
      params: { id: "7" },
      locals: role ? { user: { id: 5, role }, authToken: "tok" } : {},
      request: { formData: vi.fn().mockResolvedValue(data) },
    })
  );
}

/** @param {Record<string, any>} answers by the end of the path; an Error rejects */
function backend(answers) {
  vi.mocked(api.apiFetch).mockImplementation(async (path) => {
    const key = Object.keys(answers).find((end) =>
      path.split("?")[0].endsWith(end),
    );
    const answer = key ? answers[key] : undefined;
    if (answer instanceof Error) throw answer;
    return answer;
  });
}

const httpError = (
  /** @type {number} */ status,
  /** @type {any} */ extra = {},
) =>
  Object.assign(new Error(extra.message ?? "x"), {
    kind: "http",
    status,
    ...extra,
  });

const READY = {
  "/appointments": PATIENT,
  "/treatments": TREATMENTS,
  "/slots": SLOTS,
};
const FIELDS = {
  slot: "2099-01-05|10:00|3",
  treatmentId: "1",
  channel: "PHONE",
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Booking guard", () => {
  it.each(["DENTIST", "PATIENT", "OTHER"])(
    "answers 403 to %s before any backend call",
    async (role) => {
      await expect(load(eventFor({ role }))).rejects.toMatchObject({
        status: 403,
      });
      await expect(
        actions.default(eventFor({ role, fields: FIELDS })),
      ).rejects.toMatchObject({ status: 403 });
      expect(api.apiFetch).not.toHaveBeenCalled();
    },
  );

  it("sends a visitor to login", async () => {
    for (const run of [load, actions.default]) {
      await expect(run(eventFor({ role: "" }))).rejects.toMatchObject({
        status: 303,
      });
    }
  });
});

describe("Booking search", () => {
  const calls = () =>
    vi.mocked(api.apiFetch).mock.calls.map(([path]) => String(path));

  it("asks for times only once a treatment is chosen", async () => {
    backend(READY);
    const data = /** @type {any} */ (await load(eventFor()));
    expect(data).toMatchObject({ outcome: "shown", slots: null });
    expect(calls().some((path) => path.includes("/slots"))).toBe(false);
  });

  it("passes the search on and drops what cannot be used", async () => {
    backend(READY);
    await load(
      eventFor({
        query:
          "?treatmentId=1&dentistId=3&period=MORNING&from=2099-01-05&after=10:30",
      }),
    );
    expect(calls()).toContain(
      "/api/reception/patients/7/slots?treatmentId=1&dentistId=3&period=MORNING&from=2099-01-05&after=10%3A30",
    );
    vi.mocked(api.apiFetch).mockClear();
    const data = /** @type {any} */ (
      await load(
        eventFor({
          query:
            "?treatmentId=1&dentistId=x&period=NIGHT&from=2001-01-01&after=10:30",
        }),
      )
    );
    expect(calls()).toContain(
      `/api/reception/patients/7/slots?treatmentId=1&from=${data.today}`,
    );
  });

  it.each(["/appointments", "/slots"])(
    "asks for the identity when %s answers 403",
    async (path) => {
      backend({ ...READY, [path]: httpError(403) });
      expect(await load(eventFor({ query: "?treatmentId=1" }))).toEqual({
        outcome: "unidentified",
      });
    },
  );

  it("never shows a failed search as no free times", async () => {
    backend({ ...READY, "/slots": httpError(500) });
    const data = /** @type {any} */ (
      await load(eventFor({ query: "?treatmentId=1" }))
    );
    render(Page, { props: { data, form: null } });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No pudimos buscar horarios",
    );
    expect(
      screen.queryByText("No hay horarios libres"),
    ).not.toBeInTheDocument();
  });
});

describe("Booking form", () => {
  const show = async (/** @type {any} */ form = null, from = "2099-01-05") => {
    backend(READY);
    const data = /** @type {any} */ (
      await load(eventFor({ query: `?treatmentId=1&from=${from}` }))
    );
    return render(Page, { props: { data, form } });
  };

  it("keeps the original search date when continuing on another day", async () => {
    await show(null, "2099-01-02");
    const href = screen
      .getByRole("link", { name: "Ver más horarios" })
      .getAttribute("href");
    expect(href).toBe(
      "?treatmentId=1&from=2099-01-02&after=10%3A15&afterDate=2099-01-05",
    );
    await load(eventFor({ query: href }));
    expect(api.apiFetch).toHaveBeenCalledWith(
      `/api/reception/patients/7/slots${href}`,
      expect.anything(),
    );
  });

  it("offers every professional of each time and warns only for the close one", async () => {
    const user = userEvent.setup();
    await show();
    const first = screen.getByRole("group", { name: /10:00–10:45/ });
    expect(first).toHaveTextContent(/Eva Ruiz.*Ada Zárate/s);
    const notice = () => screen.queryByLabelText("Ya se lo avisé al paciente");

    expect(notice()).not.toBeInTheDocument();
    await user.click(screen.getAllByRole("radio", { name: /Ada Zárate/ })[0]);
    expect(notice()).toBeRequired();
    await user.click(screen.getAllByRole("radio", { name: /Ada Zárate/ })[1]);
    expect(notice()).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Ver más horarios" }),
    ).toHaveAttribute("href", "?treatmentId=1&from=2099-01-05&after=10%3A15");
  });

  it("marks each missing choice beside it, only until it is made", async () => {
    const user = userEvent.setup();
    await show({
      success: false,
      fieldErrors: {
        slot: "Elegí un horario.",
        channel: "Elegí cómo lo pidió.",
      },
    });
    const phone = screen.getByLabelText("Por teléfono");
    const time = screen.getAllByRole("radio", { name: /Ada Zárate/ })[1];
    expect(time).toHaveClass("is-invalid");
    expect(time).toHaveAccessibleDescription("Elegí un horario.");
    expect(phone).toHaveAccessibleDescription("Elegí cómo lo pidió.");

    await user.click(time);
    expect(time).not.toHaveClass("is-invalid");
    expect(screen.queryByText("Elegí un horario.")).not.toBeInTheDocument();
    expect(phone).toHaveClass("is-invalid");
  });

  it("does not offer booking again when the answer is unknown", async () => {
    await show({ success: false, uncertain: true });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No sabemos si el turno se guardó",
    );
    expect(
      screen.queryByRole("button", { name: "Reservar turno" }),
    ).not.toBeInTheDocument();
  });

  it("hides everything when the identification expired on confirming", async () => {
    await show({ success: false, unidentified: true });
    expect(
      screen.getByText("La confirmación de identidad venció"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Ana Paz/)).not.toBeInTheDocument();
  });
});

describe("Booking action", () => {
  const run = (/** @type {any} */ fields = FIELDS) =>
    /** @type {any} */ (actions.default(eventFor({ fields })));

  it("gives back the valid choice when the other one is missing", async () => {
    const noChannel = (await run({ ...FIELDS, channel: "" })).data;
    expect(noChannel.slot).toBe(FIELDS.slot);
    expect(noChannel).not.toHaveProperty("channel");
    const noSlot = (await run({ ...FIELDS, slot: "nada" })).data;
    expect(noSlot.channel).toBe(FIELDS.channel);
    expect(noSlot).not.toHaveProperty("slot");
  });

  it("books and opens the patient's appointments", async () => {
    backend({ "/appointments": { id: 55 } });
    await expect(run({ ...FIELDS, lateNoticeGiven: "on" })).rejects.toEqual(
      expect.objectContaining({
        status: 303,
        location: "/reception/patients/7?booked=55",
      }),
    );
    const [, options] = vi.mocked(api.apiFetch).mock.calls[0];
    expect(JSON.parse(/** @type {string} */ (options?.body))).toEqual({
      treatmentId: 1,
      dentistId: 3,
      date: "2099-01-05",
      time: "10:00",
      channel: "PHONE",
      lateNoticeGiven: true,
    });
  });

  it.each([
    [{ ...FIELDS, slot: "" }, ["slot"]],
    [{ ...FIELDS, slot: "2099-01-05|25:00|3" }, ["slot"]],
    [{ ...FIELDS, channel: "ONLINE" }, ["channel"]],
    [{}, ["slot", "channel"]],
  ])("names what to correct in %o", async (fields, wrong) => {
    const result = await run(fields);
    expect(result.status).toBe(400);
    expect(Object.keys(result.data.fieldErrors)).toEqual(wrong);
    expect(api.apiFetch).not.toHaveBeenCalled();
  });

  it.each([
    ["an outage", httpError(503)],
    ["a lost connection", Object.assign(new Error("x"), { kind: "network" })],
    ["an answer without an id", {}],
  ])("does not guess the result after %s", async (_name, answer) => {
    backend({ "/appointments": answer });
    expect((await run()).data).toEqual({ success: false, uncertain: true });
  });

  it("tells a taken time, a missing notice and a lost identity apart", async () => {
    backend({ "/appointments": httpError(409, { message: "Ocupado" }) });
    expect((await run()).data).toEqual({
      success: false,
      channel: FIELDS.channel,
      outdated: true,
      fieldErrors: { slot: "Ocupado" },
    });
    backend({
      "/appointments": httpError(409, {
        message: "Avisale",
        fieldErrors: { lateNoticeGiven: "Avisale" },
      }),
    });
    const late = (await run()).data;
    expect(late).toMatchObject({
      noticeSlot: FIELDS.slot,
      channel: FIELDS.channel,
    });
    expect(Object.keys(late.fieldErrors)).toEqual(["lateNotice"]);
    expect(late.outdated).toBeUndefined();
    backend({ "/appointments": httpError(403) });
    expect((await run()).data).toEqual({ success: false, unidentified: true });
  });
});
