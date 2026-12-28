import { json } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders, isUncertainBackendError } from "#lib/api.js";
import { BACKEND_UNAVAILABLE_MESSAGE } from "#lib/sessionGuard.js";
import { isValidIsoDate } from "#lib/utils/clinicClock.js";
import { usefulErrorMessage } from "#lib/utils/formatters.js";
import { parseNumericId } from "#lib/validation/routeId.js";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

const PASSTHROUGH_ERROR_STATUSES = new Set([400, 401, 403, 404]);
const ALLOWED_ROLES = new Set(["ADMIN", "DENTIST", "PATIENT"]);

/** @type {import('./$types').RequestHandler} */
export async function GET({ locals, url }) {
  if (locals.backendUnavailable) {
    return json(
      { message: BACKEND_UNAVAILABLE_MESSAGE },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  if (!locals.user || !locals.authToken) {
    return json(
      { message: "Tu sesión venció. Volvé a ingresar." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  if (locals.user.mustChangePassword) {
    return json(
      {
        message: "Tenés que cambiar tu contraseña temporal antes de continuar.",
      },
      { status: 403, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  if (!ALLOWED_ROLES.has(locals.user.role)) {
    return json(
      { message: "No tenés permisos para consultar disponibilidad." },
      { status: 403, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const dentistId = parseNumericId(url.searchParams.get("dentistId"));
  const date = (url.searchParams.get("date") || "").trim();
  if (!dentistId || !isValidIsoDate(date)) {
    return json(
      { message: "Seleccioná un odontólogo y una fecha válida." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  let patientQuery = "";
  const rawPatientId = url.searchParams.get("patientId");
  if (
    locals.user.role !== "PATIENT" &&
    rawPatientId !== null &&
    rawPatientId.trim() !== ""
  ) {
    const patientId = parseNumericId(rawPatientId);
    if (!patientId) {
      return json(
        { message: "Seleccioná un paciente válido." },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }
    patientQuery = `&patientId=${patientId}`;
  }

  try {
    const slots = await apiFetch(
      `/api/appointments/availability?dentistId=${dentistId}&date=${encodeURIComponent(date)}${patientQuery}`,
      { headers: getAuthHeaders(locals.authToken) },
    );

    if (
      !Array.isArray(slots) ||
      !slots.every((slot) => typeof slot === "string")
    ) {
      return json(
        {
          message: "No pudimos consultar los horarios libres en este momento.",
        },
        { status: 503, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    return json(slots, { status: 200, headers: PRIVATE_NO_STORE_HEADERS });
  } catch (error) {
    const err = /** @type {any} */ (error);
    if (isUncertainBackendError(err)) {
      return json(
        {
          message: "No pudimos consultar los horarios libres en este momento.",
        },
        { status: 503, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }

    const status = PASSTHROUGH_ERROR_STATUSES.has(err?.status)
      ? err.status
      : 503;
    const message = usefulErrorMessage(err?.message, err)
      ? err.message
      : "No pudimos consultar los horarios libres.";

    return json({ message }, { status, headers: PRIVATE_NO_STORE_HEADERS });
  }
}
