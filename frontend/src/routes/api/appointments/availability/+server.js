import { json } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders, isUncertainBackendError } from "#lib/api.js";
import { BACKEND_UNAVAILABLE_MESSAGE } from "#lib/sessionGuard.js";
import { availabilityUrl } from "#lib/utils/booking.js";
import { isValidIsoDate } from "#lib/utils/clinicClock.js";
import { usefulErrorMessage } from "#lib/utils/formatters.js";
import { parseNumericId } from "#lib/validation/routeId.js";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

const PASSTHROUGH_ERROR_STATUSES = new Set([400, 401, 403, 404, 409]);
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

  const isPatient = locals.user.role === "PATIENT";
  /** @type {Record<string, string>} */
  const choice = {};
  let incomplete = false;
  // A patient has no appointment to exclude: only staff may name one.
  for (const name of isPatient
    ? ["treatmentId", "durationMinutes"]
    : ["appointmentId", "treatmentId", "durationMinutes"]) {
    const raw = url.searchParams.get(name);
    if (raw === null) continue;
    const value = parseNumericId(raw);
    if (value) choice[name] = value;
    else incomplete = true;
  }
  if (incomplete || (!choice.treatmentId && !choice.appointmentId)) {
    return json(
      { message: "Elegí una prestación para ver los horarios." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  let patientId = "";
  const rawPatientId = url.searchParams.get("patientId");
  if (!isPatient && rawPatientId !== null && rawPatientId.trim() !== "") {
    patientId = parseNumericId(rawPatientId) ?? "";
    if (!patientId) {
      return json(
        { message: "Seleccioná un paciente válido." },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }
  }

  try {
    const slots = await apiFetch(
      availabilityUrl({ dentistId, date, ...choice, patientId }),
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
