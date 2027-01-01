import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { tick } from "svelte";

/** @type {Array<(navigation: any) => void>} */
const navigations = [];
/** @type {Array<(result: any) => Promise<void>>} */
const pending = [];
const submits = vi.fn();
const applyReceipt = vi.fn();
const refresh = vi.hoisted(() => vi.fn());

vi.mock("$app/navigation", () => ({
  afterNavigate: (/** @type {any} */ callback) => navigations.push(callback),
  refreshAll: refresh,
}));
vi.mock("$app/forms", () => ({
  enhance: (
    /** @type {HTMLFormElement} */ formEl,
    /** @type {any} */ submitFn,
  ) => {
    const onSubmit = async (/** @type {SubmitEvent} */ event) => {
      event.preventDefault();
      let cancelled = false;
      const callback = await submitFn({
        cancel: () => (cancelled = true),
        formElement: formEl,
      });
      if (cancelled || !callback) return;
      submits();
      pending.push((result) =>
        callback({
          result,
          // Kit refreshes data before applying a successful action result.
          update: async ({ refreshAll } = { refreshAll: true }) => {
            if (refreshAll) await refresh();
            applyReceipt(result);
          },
        }),
      );
    };
    formEl.addEventListener("submit", onSubmit);
    return { destroy: () => formEl.removeEventListener("submit", onSubmit) };
  },
}));

import Page from "./+page.svelte";

const data = (userId = 4) =>
  /** @type {any} */ ({
    isPatient: true,
    patients: [],
    dentists: [{ id: 2, firstName: "María", lastName: "González" }],
    user: { id: userId, role: "PATIENT" },
    initialDentistId: "2",
    initialDate: "2030-07-08",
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
    clinicNowIso: "2030-07-05T13:00:00.000Z",
  });

const UNKNOWN = "No sabemos si el turno se guardó";
const WAITING = "Todavía estamos esperando la respuesta";

async function send(userId = 4) {
  const user = userEvent.setup();
  const view = render(Page, { props: { data: data(userId), form: null } });
  await user.click(screen.getByRole("radio", { name: /Control/ }));
  await user.click(await screen.findByRole("radio", { name: "10:00–10:30" }));
  await user.click(screen.getByRole("button", { name: "Confirmar turno" }));
  return { ...view, user };
}

/** The top navigation "Pedir turno" reuses the component. */
async function reopen() {
  navigations.at(-1)?.({ type: "link" });
  await tick();
}

const button = () =>
  screen.getByRole("button", { name: /Confirm(ar turno|ando…)/ });
const answer = async (/** @type {any} */ result) => {
  await pending.shift()?.(result);
  await tick();
};

const SAVED = { type: "success", data: { success: true } };
const REJECTED = { type: "success", data: { success: false, error: "No" } };
const UNCERTAIN = {
  type: "success",
  data: { success: false, uncertain: true },
};

beforeEach(() => {
  navigations.length = 0;
  pending.length = 0;
  submits.mockClear();
  applyReceipt.mockClear();
  refresh.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(["10:00", "10:30"]))),
  );
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
});

describe.each([
  ["the reused form", reopen],
  [
    "a form opened again from another page",
    async () => {
      cleanup();
      render(Page, { props: { data: data(), form: null } });
    },
  ],
])("Booking still being sent, seen from %s", (_name, again) => {
  it("says it is still waiting and cannot send", async () => {
    await send();
    await again();
    expect(document.body).toHaveTextContent(WAITING);
    expect(button()).toBeDisabled();
    await answer(REJECTED);
  });

  it.each([
    ["saved", SAVED],
    ["uncertain", UNCERTAIN],
    ["lost", { type: "error" }],
    ["redirected", { type: "redirect", location: "/login" }],
  ])("stays locked with the warning when it was %s", async (_kind, result) => {
    await send();
    await again();
    await answer(result);
    await waitFor(() => expect(document.body).toHaveTextContent(UNKNOWN));
    expect(document.body).not.toHaveTextContent(WAITING);
    expect(
      screen.getByRole("link", { name: "Revisar Mis turnos" }),
    ).toHaveAttribute("href", "/appointments");
    expect(button()).toBeDisabled();
    expect(document.body).not.toHaveTextContent("Tu turno está confirmado");
  });

  it("keeps the warning if navigation occurs during the success refresh", async () => {
    await send();
    let release = () => {};
    refresh.mockImplementationOnce(
      () => new Promise((resolve) => (release = () => resolve(null))),
    );
    const finished = answer(SAVED);
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    await again();
    release();
    await finished;
    expect(applyReceipt).not.toHaveBeenCalled();
    expect(document.body).toHaveTextContent(UNKNOWN);
    expect(document.body).not.toHaveTextContent(WAITING);
    expect(button()).toBeDisabled();
    expect(
      screen.getByRole("link", { name: "Revisar Mis turnos" }),
    ).toHaveAttribute("href", "/appointments");
  });

  it("is free again after a clear rejection", async () => {
    await send();
    await again();
    await answer(REJECTED);
    await waitFor(() => expect(button()).toBeEnabled());
    expect(document.body).not.toHaveTextContent(UNKNOWN);
    expect(document.body).not.toHaveTextContent(WAITING);
  });
});

it.each([
  ["saved", SAVED],
  ["uncertain", UNCERTAIN],
  ["lost", { type: "error" }],
])(
  "keeps the warning when it was %s before the form was opened again",
  async (_kind, result) => {
    await send();
    cleanup();
    await answer(result);
    render(Page, { props: { data: data(), form: null } });
    // SvelteKit also runs the callback after mounting the page from a link.
    await reopen();
    expect(document.body).toHaveTextContent(UNKNOWN);
    expect(button()).toBeDisabled();
  },
);

it("does not carry one patient's booking over to another", async () => {
  await send();
  cleanup();
  await answer(SAVED);
  render(Page, { props: { data: data(9), form: null } });
  expect(document.body).not.toHaveTextContent(UNKNOWN);
  expect(button()).toBeEnabled();
});

it("drops the taken-time notice once another time is picked", async () => {
  const user = userEvent.setup();
  render(Page, { props: { data: data(), form: null } });
  await user.click(screen.getByRole("radio", { name: /Control/ }));
  await user.click(await screen.findByRole("radio", { name: "10:00–10:30" }));
  vi.mocked(fetch).mockImplementation(
    async () => new Response(JSON.stringify(["11:00"])),
  );
  await user.click(
    /** @type {HTMLElement} */ (
      document.querySelectorAll('input[name="dayChoice"]')[2]
    ),
  );
  await screen.findByRole("radio", { name: "11:00–11:30" });
  expect(document.body).toHaveTextContent("ya no está libre");
  await user.click(screen.getByRole("radio", { name: "11:00–11:30" }));
  expect(document.body).not.toHaveTextContent("ya no está libre");
});

it("asks for the duration, focuses it and clears the message on choosing", async () => {
  const user = userEvent.setup();
  const several = data();
  several.treatments[0].durations = [30, 60];
  render(Page, { props: { data: several, form: null } });
  await user.click(screen.getByRole("radio", { name: /Control/ }));
  await user.click(screen.getByRole("button", { name: "Confirmar turno" }));
  expect(screen.getByText("Elegí la duración.")).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent("Elegí qué necesitás.");
  await waitFor(() =>
    expect(screen.getByRole("radio", { name: "30 min" })).toHaveFocus(),
  );
  await user.click(screen.getByRole("radio", { name: "60 min" }));
  expect(screen.queryByText("Elegí la duración.")).toBeNull();
  expect(submits).not.toHaveBeenCalled();
});
