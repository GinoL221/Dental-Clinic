import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { tick } from "svelte";
import { render, screen, within } from "@testing-library/svelte";
import { beforeNavigate } from "$app/navigation";
import { enhance } from "$app/forms";
import SearchPage from "./+page.svelte";
import IdentifyPage from "./identify/+page.svelte";
import AddPage from "./add/+page.svelte";

vi.mock("$app/navigation", () => ({ beforeNavigate: vi.fn() }));
vi.mock("$app/forms", () => ({ enhance: vi.fn(() => ({})) }));

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

/** @param {any} Page @param {any} form */
const show = (Page, form = null) =>
  render(Page, { props: { data: /** @type {any} */ ({}), form } });

const PATIENT = {
  id: 1,
  firstName: "Juan",
  lastName: "Pérez",
  maskedCardIdentity: "****5678",
  phoneMissing: false,
};

/** Every control is inside a POST form, so typed data never reaches the URL. */
function formsArePost(/** @type {HTMLElement} */ container) {
  const forms = [...container.querySelectorAll("form")];
  expect(forms.length).toBeGreaterThan(0);
  for (const form of forms) expect(form.method).toBe("post");
}

/**
 * Starts a submission of the last enhanced form and returns its result handler.
 */
function submit() {
  const [, handler] = /** @type {any} */ (vi.mocked(enhance).mock.lastCall);
  const cancel = vi.fn();
  const finish = handler({ cancel });
  return { cancel, finish };
}

describe("Search screen", () => {
  it("offers both search modes and the relative note, with no results yet", () => {
    const { container } = show(SearchPage);
    formsArePost(container);
    expect(screen.getByLabelText("DNI")).toHaveValue("");
    expect(screen.getByLabelText("Nombre")).toHaveValue("");
    expect(screen.getByLabelText("Apellido")).toHaveValue("");
    expect(screen.getByText(/solo para el propio paciente/)).toHaveTextContent(
      /disponibilidad general.*sin confirmar.*administración/,
    );
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("lists matches with masked DNI and the missing phone notice", () => {
    show(SearchPage, {
      searched: true,
      results: [PATIENT, { ...PATIENT, id: 2, phoneMissing: true }],
      hasMore: false,
      oldData: { firstName: "Juan", lastName: "Pé" },
    });
    const rows = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Juan Pérez");
    expect(rows[0]).toHaveTextContent("DNI ****5678");
    expect(rows[0]).not.toHaveTextContent("Falta el teléfono");
    expect(rows[1]).toHaveTextContent("Falta el teléfono");
    expect(
      within(rows[0]).getByRole("link", { name: /Confirmar identidad/ }),
    ).toHaveAttribute("href", "/reception/patients/identify");
    expect(screen.getByLabelText("Apellido")).toHaveValue("Pé");
    expect(screen.queryByText(/más de 10/)).not.toBeInTheDocument();
  });

  it("says when there are more than 10", () => {
    show(SearchPage, { searched: true, results: [PATIENT], hasMore: true });
    expect(screen.getByText(/más de 10/)).toBeInTheDocument();
  });

  it("offers registration when nothing matches", () => {
    show(SearchPage, { searched: true, results: [], hasMore: false });
    expect(
      screen.getByRole("heading", { name: "No encontramos pacientes" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Registrar paciente" }),
    ).toHaveAttribute("href", "/reception/patients/add");
  });

  it.each([
    [true, "Revisá la búsqueda"],
    [false, "No se pudo buscar"],
  ])("tells an invalid search (%s) from a failed request", (invalid, title) => {
    show(SearchPage, {
      success: false,
      invalid,
      error: "Detalle",
      oldData: { cardIdentity: "12a" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(title);
    expect(screen.getByRole("alert")).toHaveTextContent("Detalle");
    expect(screen.getByLabelText("DNI")).toHaveValue("12a");
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(
      screen.queryByText("No encontramos pacientes"),
    ).not.toBeInTheDocument();
  });

  it("shows too many attempts as such, keeping what was typed", () => {
    show(SearchPage, {
      success: false,
      throttled: true,
      error: "Hiciste demasiados intentos.",
      oldData: { cardIdentity: "123" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Hiciste demasiados intentos.",
    );
    expect(screen.getByRole("alert")).not.toHaveTextContent(
      /No se pudo buscar|Revisá la búsqueda/,
    );
    expect(screen.getByLabelText("DNI")).toHaveValue("123");
    expect(
      screen.queryByText("No encontramos pacientes"),
    ).not.toBeInTheDocument();
  });

  it("hides the previous results as soon as another search starts", async () => {
    show(SearchPage, { searched: true, results: [PATIENT], hasMore: false });
    submit();
    await tick();
    expect(screen.queryByText("Juan Pérez")).not.toBeInTheDocument();
    expect(submit().cancel).toHaveBeenCalled();
  });

  it("drops an answer that arrives after leaving, and reports a lost one", async () => {
    const { unmount } = show(SearchPage);
    const lost = submit();
    const update = vi.fn();
    await lost.finish({ result: { type: "error" }, update });
    expect(update).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo buscar");

    const late = submit();
    unmount();
    await late.finish({ result: { type: "success" }, update });
    expect(update).not.toHaveBeenCalled();
  });
});

describe("Identity screen", () => {
  it("asks for the four data with nothing prefilled or suggested", () => {
    const { container } = show(IdentifyPage);
    formsArePost(container);
    const inputs = [...container.querySelectorAll("input")];
    expect(inputs.map((input) => input.name)).toEqual([
      "firstName",
      "lastName",
      "cardIdentity",
      "email",
    ]);
    for (const input of inputs) {
      expect(input).toHaveValue("");
      expect(input).toBeRequired();
      expect(input).toHaveAttribute("autocomplete", "off");
      expect(input).not.toHaveAttribute("placeholder");
    }
    expect(
      screen.getByText(/solo para el propio paciente/),
    ).toBeInTheDocument();
  });

  it.each([
    ["11 5555-0001", "11 5555-0001"],
    [null, "Falta el teléfono"],
  ])("confirms identity with phone %s", (phone, shown) => {
    const { container } = show(IdentifyPage, {
      identified: true,
      patient: { ...PATIENT, phone },
    });
    expect(
      screen.getByRole("heading", { name: "Identidad confirmada" }),
    ).toBeInTheDocument();
    expect(container).toHaveTextContent("Juan Pérez");
    expect(container).toHaveTextContent("****5678");
    expect(container).toHaveTextContent(shown);
    if (!phone) {
      expect(container).toHaveTextContent(/el paciente o administración/i);
    }
    expect(
      screen.getByRole("link", { name: "Ver próximos turnos" }),
    ).toHaveAttribute("href", "/reception/patients/1");
    expect(
      screen.getByRole("link", { name: "Ver próximos turnos" }),
    ).toHaveAttribute("data-sveltekit-preload-data", "off");
    expect(container.querySelector("input")).toBeNull();
  });

  it("shows one generic mismatch message and keeps what was typed", () => {
    show(IdentifyPage, {
      success: false,
      mismatch: true,
      error: "No pudimos confirmar la identidad con esos datos",
      oldData: {
        firstName: "Juan",
        lastName: "Pérez",
        cardIdentity: "1",
        email: "j@x.test",
      },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No pudimos confirmar la identidad con esos datos",
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/administración/);
    expect(screen.getByLabelText(/Email/)).toHaveValue("j@x.test");
  });

  it("drops the previous field errors when the response is lost", async () => {
    show(IdentifyPage, {
      success: false,
      fieldErrors: { email: "Email del intento anterior" },
      oldData: { email: "j@x.test" },
    });
    await submit().finish({ result: { type: "error" }, update: vi.fn() });
    expect(
      screen.queryByText("Email del intento anterior"),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Email/)).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No pudimos verificar la identidad",
    );
  });

  it("asks to wait after too many attempts, without calling it a mismatch", () => {
    show(IdentifyPage, {
      success: false,
      throttled: true,
      error: "Hiciste demasiados intentos.",
      oldData: { email: "j@x.test" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Hiciste demasiados intentos.",
    );
    expect(screen.getByRole("alert")).not.toHaveTextContent(/administración/);
    expect(screen.getByLabelText(/Email/)).toHaveValue("j@x.test");
  });
});

describe("Registration screen", () => {
  it("asks for the registration data only, with no password field", () => {
    const { container } = show(AddPage);
    formsArePost(container);
    expect(
      [...container.querySelectorAll("input")].map((input) => input.name),
    ).toEqual([
      "cardIdentity",
      "firstName",
      "lastName",
      "email",
      "phone",
      "street",
      "number",
      "location",
      "province",
    ]);
    for (const input of container.querySelectorAll("input")) {
      expect(input).toHaveAttribute("autocomplete", "off");
    }
  });

  it("shows the temporary password once, with the leave guard", () => {
    const { container } = show(AddPage, {
      created: true,
      temporaryPassword: "Temp-abc",
      createdEmail: "j@x.test",
      createdName: "Juan Pérez",
    });
    expect(screen.getByText("Temp-abc")).toBeInTheDocument();
    expect(screen.getByText(/se muestra una sola vez/)).toBeInTheDocument();
    for (const link of container.querySelectorAll("a")) {
      expect(link.getAttribute("href")).not.toContain("Temp-abc");
    }
    const cancel = vi.fn();
    vi.mocked(beforeNavigate).mock.lastCall?.[0](
      /** @type {any} */ ({ cancel }),
    );
    expect(cancel).toHaveBeenCalled();
  });

  it("keeps typed data and points to the DNI search after an uncertain result", () => {
    show(AddPage, {
      success: false,
      uncertain: true,
      error: "No pudimos confirmar",
      oldData: { firstName: "Juan", phone: "11 5555-0001" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos confirmar");
    expect(screen.getByRole("link", { name: "Buscar el DNI" })).toHaveAttribute(
      "href",
      "/reception/patients",
    );
    expect(screen.getByLabelText(/Teléfono/)).toHaveValue("11 5555-0001");
  });

  const STALE = {
    success: false,
    fieldErrors: { phone: "Teléfono del intento anterior" },
    oldData: { phone: "1" },
  };

  it("drops the previous field errors when the response is lost", async () => {
    show(AddPage, STALE);
    await submit().finish({ result: { type: "error" }, update: vi.fn() });
    expect(
      screen.queryByText("Teléfono del intento anterior"),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Teléfono/)).not.toHaveAttribute(
      "aria-invalid",
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/No pudimos confirmar/);
    expect(screen.getByLabelText(/Teléfono/)).toHaveValue("1");
  });

  /** Runs the page's own leave guard, as an in-app navigation would. */
  async function leave(/** @type {Record<string, unknown>} */ extra = {}) {
    const cancel = vi.fn();
    vi.mocked(beforeNavigate).mock.calls[0][0](
      /** @type {any} */ ({
        cancel,
        type: "link",
        willUnload: false,
        ...extra,
      }),
    );
    await tick();
    return cancel;
  }
  const WARNING = /puede haber quedado registrado.*contraseña temporal/;

  it("stops leaving once while saving, and still applies the answer", async () => {
    show(AddPage);
    expect(await leave()).not.toHaveBeenCalled();
    const { finish } = submit();
    await tick();
    expect(screen.queryByText(WARNING)).not.toBeInTheDocument();

    expect(await leave()).toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(WARNING);

    const update = vi.fn();
    await finish({ result: { type: "success" }, update });
    expect(update).toHaveBeenCalled();
    expect(screen.queryByText(WARNING)).not.toBeInTheDocument();
  });

  it("lets a second attempt leave and then drops the late answer", async () => {
    show(AddPage);
    const { finish } = submit();
    await leave();
    expect(await leave()).not.toHaveBeenCalled();

    const update = vi.fn();
    await finish({ result: { type: "success" }, update });
    expect(update).not.toHaveBeenCalled();
  });

  it("requests a browser confirmation on unload without losing the answer", async () => {
    show(AddPage);
    const unload = { type: "leave", willUnload: true };
    expect(await leave(unload)).not.toHaveBeenCalled();
    const { finish } = submit();
    expect(await leave(unload)).toHaveBeenCalled();
    const update = vi.fn();
    await finish({ result: { type: "success" }, update });
    expect(update).toHaveBeenCalled();
    expect(await leave(unload)).not.toHaveBeenCalled();
  });

  it("does not stop a redirect from the app while saving", async () => {
    const navigation = { type: "goto" };
    show(AddPage);
    submit();
    expect(await leave(navigation)).not.toHaveBeenCalled();
    expect(screen.queryByText(WARNING)).not.toBeInTheDocument();
  });

  it("does not claim anything when the response never arrives", async () => {
    show(AddPage);
    const update = vi.fn();
    await submit().finish({ result: { type: "error" }, update });
    expect(update).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      /No pudimos confirmar.*buscá el DNI/,
    );
  });
});
