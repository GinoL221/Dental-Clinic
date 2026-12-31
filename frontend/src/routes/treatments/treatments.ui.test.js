import { describe, it, expect, vi } from "vitest";
import { tick } from "svelte";
import userEvent from "@testing-library/user-event";
import { render, screen, within } from "@testing-library/svelte";
import { enhance } from "$app/forms";
import ListPage from "./+page.svelte";
import AddPage from "./add/+page.svelte";
import EditPage from "./edit/[id]/+page.svelte";

vi.mock("$app/forms", () => ({ enhance: vi.fn(() => ({})) }));
vi.mock("$app/state", () => ({
  page: { url: new URL("http://localhost/treatments/edit/5") },
}));

const ORTHO = { id: 3, name: "Ortodoncia" };
const CONTROL = {
  id: 5,
  name: "Control",
  specialty: ORTHO,
  durations: [60, 90],
  directBooking: false,
  active: true,
  dentists: [{ id: 2, firstName: "María", lastName: "González" }],
};
const BRACES = {
  id: 6,
  name: "Consulta inicial",
  specialty: ORTHO,
  durations: [30],
  directBooking: true,
  active: false,
  dentists: [],
};
const CONFLICT = /con reserva directa admite una sola duración/i;

/** @param {any} data @param {any} [form] */
const renderEdit = (data = {}, form = null) =>
  render(EditPage, {
    props: {
      data: /** @type {any} */ ({
        treatment: CONTROL,
        dentists: [],
        dentistsUnavailable: false,
        ...data,
      }),
      form,
    },
  });

const checkbox = (/** @type {string | RegExp} */ name) =>
  screen.getByRole("checkbox", { name });

describe("Treatment list", () => {
  it("groups by specialty and describes each one", () => {
    render(ListPage, {
      props: { data: /** @type {any} */ ({ treatments: [CONTROL, BRACES] }) },
    });
    expect(
      screen.getByRole("heading", { level: 2, name: "Ortodoncia" }),
    ).toBeInTheDocument();
    const [, control, braces] = screen.getAllByRole("row");
    expect(control).toHaveTextContent("60 o 90 min");
    expect(control).toHaveTextContent("Con indicación del odontólogo");
    expect(control).toHaveTextContent("Activa");
    expect(control).toHaveTextContent("María González");
    expect(braces).toHaveTextContent("30 min");
    expect(braces).toHaveTextContent("Reserva directa");
    expect(braces).toHaveTextContent("Desactivada");
    expect(braces).toHaveTextContent(
      "Sin odontólogos habilitados: nadie puede reservarla",
    );
    expect(
      within(control).getByRole("link", {
        name: "Editar Control de Ortodoncia",
      }),
    ).toHaveAttribute("href", "/treatments/edit/5");
  });

  it("explains an empty catalogue and links to creating one", () => {
    render(ListPage, {
      props: { data: /** @type {any} */ ({ treatments: [] }) },
    });
    expect(
      screen.getByRole("heading", { name: "Todavía no hay prestaciones" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: /Agregar prestación/ }),
    ).toHaveLength(1);
    // Booking does not depend on the catalogue yet.
    expect(document.body).not.toHaveTextContent(/no se (puede )?reserva/i);
  });
});

describe("Durations and direct booking", () => {
  it("offers the four durations and warns before sending a conflict", async () => {
    const user = userEvent.setup();
    render(AddPage, {
      props: { data: /** @type {any} */ ({ specialties: [ORTHO] }) },
    });
    const group = screen.getByRole("group", { name: /Duraciones/ });
    expect(within(group).getAllByRole("checkbox")).toHaveLength(4);

    await user.click(checkbox("60 min"));
    await user.click(checkbox("90 min"));
    expect(screen.queryByText(CONFLICT, { selector: ".alert *" })).toBeNull();

    await user.click(checkbox("Admite reserva directa"));
    expect(screen.getByRole("status")).toHaveTextContent(CONFLICT);

    await user.click(checkbox("90 min"));
    expect(screen.getByRole("status")).not.toHaveTextContent(CONFLICT);
  });

  it("keeps what was typed after a rejection, specialty included", () => {
    render(AddPage, {
      props: {
        data: /** @type {any} */ ({ specialties: [ORTHO] }),
        form: /** @type {any} */ ({
          success: false,
          error: "Ya existe una prestación con ese nombre",
          oldData: {
            name: "Carillas",
            specialtyId: "3",
            durations: [45],
            directBooking: true,
          },
        }),
      },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Ya existe");
    expect(screen.getByLabelText(/^Nombre/)).toHaveValue("Carillas");
    expect(screen.getByLabelText(/^Especialidad/)).toHaveValue("3");
    expect(checkbox("45 min")).toBeChecked();
    expect(checkbox("30 min")).not.toBeChecked();
    expect(checkbox("Admite reserva directa")).toBeChecked();
  });

  it("ties a duration error to its group", () => {
    render(AddPage, {
      props: {
        data: /** @type {any} */ ({ specialties: [ORTHO] }),
        form: /** @type {any} */ ({
          success: false,
          fieldErrors: { durations: "Indicá al menos una duración" },
        }),
      },
    });
    expect(
      screen.getByRole("group", { name: /Duraciones/ }),
    ).toHaveAccessibleDescription(/Indicá al menos una duración/);
  });

  it("points to the dentists screen when there is no specialty", () => {
    render(AddPage, {
      props: { data: /** @type {any} */ ({ specialties: [] }) },
    });
    expect(screen.getByRole("link", { name: /odontólogo/i })).toHaveAttribute(
      "href",
      "/dentists",
    );
    expect(screen.queryByRole("button", { name: /Crear/ })).toBeNull();
  });
});

describe("Edit treatment", () => {
  it("shows the specialty as fixed and offers deactivation", () => {
    renderEdit();
    expect(screen.getByText("Ortodoncia")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(checkbox("Prestación activa")).toBeChecked();
    expect(checkbox("60 min")).toBeChecked();
  });

  it("enables or disables each holder of the specialty", () => {
    renderEdit({
      dentists: [
        { id: 2, firstName: "María", lastName: "González", enabled: true },
        { id: 4, firstName: "Nicolás", lastName: "Romero", enabled: false },
      ],
    });
    expect(
      screen.getByRole("button", { name: "Deshabilitar a María González" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Habilitar a Nicolás Romero" }),
    ).toBeInTheDocument();
  });

  it("points to assigning the specialty when nobody holds it", () => {
    renderEdit();
    expect(
      screen.getByText(/Ningún odontólogo tiene la especialidad Ortodoncia/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /ficha del odontólogo/ }),
    ).toHaveAttribute("href", "/dentists");
  });

  it("does not claim nobody holds it when dentists failed to load", () => {
    renderEdit({ dentistsUnavailable: true });
    expect(screen.getByText(/No pudimos cargar/)).toBeInTheDocument();
    expect(screen.queryByText(/Ningún odontólogo tiene/)).toBeNull();
  });

  it.each([
    ["?/enable", { success: true, saved: true }, "Cambios guardados."],
    [
      "?/update",
      { success: true, dentistMessage: "Odontólogo habilitado." },
      "Odontólogo habilitado.",
    ],
  ])(
    "drops an earlier success when the answer of %s is lost",
    async (action, form, earlier) => {
      vi.mocked(enhance).mockClear();
      renderEdit(
        {
          dentists: [
            { id: 4, firstName: "Ana", lastName: "Paz", enabled: false },
          ],
        },
        form,
      );
      expect(screen.getByText(earlier)).toBeInTheDocument();

      const [, submit] = /** @type {any} */ (
        vi
          .mocked(enhance)
          .mock.calls.find(([node]) => node.getAttribute("action") === action)
      );
      const after = submit({ cancel: vi.fn(), submitter: null });
      await after({ result: { type: "error" }, update: vi.fn() });

      expect(screen.queryByText(earlier)).toBeNull();
      expect(screen.getByRole("alert")).toHaveTextContent(
        "No pudimos confirmar",
      );
    },
  );
});

describe("Treatment forms while a request is pending (D22)", () => {
  const REJECTED = {
    success: false,
    fieldErrors: {
      name: "El nombre de la prestación no puede estar vacío",
      specialtyId: "La especialidad es obligatoria",
    },
    oldData: {
      name: "Enviado",
      specialtyId: "3",
      durations: [30],
      directBooking: false,
    },
  };

  /** The handler the last rendered form registered. */
  const handler = () =>
    /** @type {any} */ (vi.mocked(enhance).mock.calls.at(-1)?.[1]);

  const renderAdd = (/** @type {any} */ form = null) =>
    render(AddPage, {
      props: { data: /** @type {any} */ ({ specialties: [ORTHO] }), form },
    });

  it("drops old field errors when the form is sent again", async () => {
    renderAdd(REJECTED);
    expect(
      screen.getAllByText("La especialidad es obligatoria").length,
    ).toBeGreaterThan(0);
    const after = handler()({ cancel: vi.fn() });
    await tick();
    expect(screen.queryAllByText("La especialidad es obligatoria")).toEqual([]);
    await after({ result: { type: "error" }, update: vi.fn() });
    expect(screen.queryAllByText("La especialidad es obligatoria")).toEqual([]);
    expect(screen.getByLabelText(/^Nombre/)).not.toHaveAttribute(
      "aria-invalid",
    );
  });

  it("keeps what was typed while the rejected request was pending", async () => {
    const user = userEvent.setup();
    const view = renderAdd();
    const name = screen.getByLabelText(/^Nombre/);
    await user.type(name, "Control");
    const after = handler()({ cancel: vi.fn() });
    await user.type(name, " anual");
    const result = {
      type: "success",
      data: {
        success: false,
        error: "Ya existe una prestación con ese nombre en la especialidad",
        oldData: { ...REJECTED.oldData, name: "Control" },
      },
    };
    await after({
      result,
      update: async () => {
        await view.rerender({ form: /** @type {any} */ (result.data) });
      },
    });
    expect(name).toHaveValue("Control anual");
    expect(screen.getByRole("alert")).toHaveTextContent("Ya existe");
  });
});
