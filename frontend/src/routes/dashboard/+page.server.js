import { error } from "@sveltejs/kit";
import { apiFetch, getAuthHeaders } from "../../lib/api.js";
import { executeAppointmentStatusUpdate } from "../../lib/server/appointmentStatusAction.js";
import { requireSession } from "../../lib/sessionGuard.js";
import { parseDashboardFilters } from "../../lib/validation/dashboardFilters.js";

const EMPTY_SNAPSHOT = {
  totalAppointments: 0,
  totalDentists: 0,
  totalPatients: 0,
  todayAppointments: 0,
  todayCancelledAppointments: 0,
  monthlyStats: [],
  upcomingAppointments: [],
  statusBreakdown: [],
  dentistBreakdown: [],
  dailyLoad: [],
  dailyLoadCapped: false,
  inProgressByDentist: [],
};

/**
 * @param {import('../../lib/validation/dashboardFilters.js').AppliedFilters} applied
 * @returns {string}
 */
function buildSnapshotQuery(applied) {
  const params = new URLSearchParams();
  if (applied.from) params.set("from", applied.from);
  if (applied.to) params.set("to", applied.to);
  if (applied.dentistId !== null && applied.dentistId !== undefined) {
    params.set("dentistId", String(applied.dentistId));
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

/** @type {import('./$types').PageServerLoad} */
export async function load({ url, locals }) {
  const { user, authToken } = requireSession(locals, url);

  if (user.role !== "ADMIN") {
    throw error(
      403,
      "No tenés permisos para acceder al dashboard. Solo los administradores pueden ver esta página.",
    );
  }

  const headers = getAuthHeaders(authToken);
  const parsed = parseDashboardFilters(url.searchParams);
  const filters = parsed.valid ? parsed.applied : parsed.raw;
  const snapshotUrl = `/api/dashboard/snapshot${parsed.valid ? buildSnapshotQuery(parsed.applied) : ""}`;

  try {
    let dentistsFailed = false;
    const [snapshot, dentists] = await Promise.all([
      apiFetch(snapshotUrl, { headers }),
      apiFetch("/api/dentists", { headers }).catch(() => {
        dentistsFailed = true;
        return [];
      }),
    ]);

    return {
      user: locals.user,
      snapshot,
      dentists,
      filters,
      clinicNowIso: new Date().toISOString(),
      ...(dentistsFailed
        ? {
            partialWarning:
              "No pudimos cargar el listado de odontólogos para el filtro.",
          }
        : {}),
      ...(parsed.valid ? {} : { filterError: parsed.error }),
    };
  } catch {
    return {
      user: locals.user,
      snapshot: EMPTY_SNAPSHOT,
      dentists: [],
      filters,
      clinicNowIso: new Date().toISOString(),
      error: "Error al cargar el dashboard",
      ...(parsed.valid ? {} : { filterError: parsed.error }),
    };
  }
}

/** @type {import('./$types').Actions} */
export const actions = {
  updateStatus: async ({ request, locals }) =>
    executeAppointmentStatusUpdate({
      request,
      locals,
      allowedRoles: ["ADMIN"],
    }),
};
