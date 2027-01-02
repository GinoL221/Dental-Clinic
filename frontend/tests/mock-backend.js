import http from "http";
import { contractDifferences } from "./contract.js";

const PORT = Number(process.env.E2E_BACKEND_PORT || 8080);

const CLINIC_TIME_ZONE = "America/Argentina/Buenos_Aires";

/**
 * Formats a Date into `YYYY-MM-DD` and minutes since midnight in Buenos Aires time.
 * @param {Date} [now]
 */
function getClinicNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: CLINIC_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  for (const part of parts) {
    if (part.type === "year") year = Number(part.value);
    else if (part.type === "month") month = Number(part.value);
    else if (part.type === "day") day = Number(part.value);
    else if (part.type === "hour") hour = Number(part.value);
    else if (part.type === "minute") minute = Number(part.value);
  }
  if (hour === 24) hour = 0;
  return {
    isoDate: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    minutesOfDay: hour * 60 + minute,
  };
}

/**
 * @param {string} iso
 * @param {number} deltaDays
 */
function addIsoDays(iso, deltaDays) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

/** @param {string} iso */
function isWeekendIso(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
  return dow === 0 || dow === 6;
}

/**
 * Steps forward or backward by `weekdayOffset` weekdays (Mon-Fri).
 * @param {string} fromIso
 * @param {number} weekdayOffset
 */
function shiftWeekdays(fromIso, weekdayOffset) {
  let cursor = fromIso;
  const step = weekdayOffset >= 0 ? 1 : -1;
  let remaining = Math.abs(weekdayOffset);
  while (remaining > 0) {
    cursor = addIsoDays(cursor, step);
    if (!isWeekendIso(cursor)) remaining -= 1;
  }
  return cursor;
}

/** @param {string} hhmm */
function toMinutes(hhmm) {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm || "");
  if (!match) return Number.NaN;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** @param {number} minutes */
function toHHMM(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

let tempMustChangePassword = true;
let tempPassword = "Temp123!";
let dentist2State = {
  id: 2,
  registrationNumber: 2002,
  firstName: "María",
  lastName: "González",
  email: "dentist@dentalclinic.com",
  specialties: [],
};
/** @type {Record<number, Record<string, unknown>>} */
let patientsState = {};
/** @type {Array<Record<string, any>>} */
let appointmentsState = [];
let nextAppointmentId = 100;
/** @type {Record<string, unknown> | null} */
let lastDentistUpdate = null;
/** @type {Record<string, unknown> | null} */
let lastAppointmentUpdate = null;

function createInitialPatients() {
  return {
    1: {
      id: 1,
      firstName: "Juan",
      lastName: "Pérez",
      email: "juan@example.com",
      cardIdentity: 12345678,
      phone: "11 5555-0001",
      admissionDate: "2026-01-10",
      address: {
        id: 1,
        street: "Av. Corrientes",
        number: 1234,
        location: "CABA",
        province: "Buenos Aires",
      },
    },
    2: {
      id: 2,
      firstName: "Ana",
      lastName: "López",
      email: "ana@example.com",
      cardIdentity: 87654321,
      phone: "11 5555-0002",
      admissionDate: "2026-02-15",
      address: {
        id: 2,
        street: "Av. Santa Fe",
        number: 2450,
        location: "CABA",
        province: "Buenos Aires",
      },
    },
    3: {
      id: 3,
      firstName: "Temp",
      lastName: "Patient",
      email: "temp@dentalclinic.com",
      cardIdentity: 33445566,
      admissionDate: "2026-03-01",
      address: {
        id: 3,
        street: "Calle Falsa",
        number: 123,
        location: "CABA",
        province: "Buenos Aires",
      },
    },
    4: {
      id: 4,
      firstName: "Lucía",
      lastName: "Demo",
      email: "patient@dentalclinic.com",
      cardIdentity: 40123456,
      phone: "11 5555-0004",
      admissionDate: "2026-03-10",
      address: {
        id: 4,
        street: "Av. Rivadavia",
        number: 4520,
        location: "CABA",
        province: "Buenos Aires",
      },
    },
  };
}

// What the booking roles can choose. A treatment with several durations needs
// an indication, so only a dentist sees it.
const bookableTreatments = [
  {
    id: 201,
    name: "Control",
    specialty: 11,
    durations: [30],
    dentists: [1, 2],
  },
  { id: 202, name: "Limpieza", specialty: 11, durations: [45], dentists: [1] },
  {
    id: 203,
    name: "Extracción",
    specialty: 12,
    durations: [60, 90],
    dentists: [2],
  },
];
const bookingSpecialties = [
  { id: 11, name: "Odontología general" },
  { id: 12, name: "Cirugía oral" },
];
let emptyCatalogue = false;
/** The next save of an appointment answers that the start was just taken. */
let rejectNextSave = false;

/** @param {{ id: number, role: string }} user */
function bookableFor(user) {
  if (emptyCatalogue) return [];
  return bookableTreatments
    .filter((t) => user.role === "DENTIST" || t.durations.length === 1)
    .map((t) => ({
      id: t.id,
      name: t.name,
      specialty: bookingSpecialties.find((s) => s.id === t.specialty),
      durations: t.durations,
      dentists: t.dentists
        .filter((id) => user.role !== "DENTIST" || id === user.id)
        .map((id) =>
          id === 2
            ? {
                id,
                firstName: dentist2State.firstName,
                lastName: dentist2State.lastName,
              }
            : { id, firstName: "Carlos", lastName: "Pérez" },
        ),
    }))
    .filter((t) => t.dentists.length > 0);
}

/**
 * The rules the real service applies to a chosen treatment.
 *
 * @param {any} payload
 * @param {{ id: number, role: string }} user
 * @param {number} dentistId
 * @returns {{ status: number, message: string } | { treatmentId: number, treatmentName: string, durationMinutes: number }}
 */
function chooseTreatment(payload, user, dentistId) {
  const treatment = bookableTreatments.find(
    (t) => t.id === Number(payload.treatmentId),
  );
  if (!treatment) return { status: 404, message: "Prestación no encontrada" };
  if (user.role !== "DENTIST" && treatment.durations.length > 1) {
    return {
      status: 409,
      message: "Esta prestación requiere indicación. Consultá a un odontólogo.",
    };
  }
  if (!treatment.dentists.includes(dentistId)) {
    return {
      status: 409,
      message:
        "El odontólogo no está habilitado para esta prestación. Elegí otro.",
    };
  }
  const duration =
    payload.durationMinutes == null
      ? treatment.durations.length === 1
        ? treatment.durations[0]
        : null
      : Number(payload.durationMinutes);
  if (duration === null || !treatment.durations.includes(duration)) {
    return { status: 400, message: "Indicá una duración permitida." };
  }
  return {
    treatmentId: treatment.id,
    treatmentName: treatment.name,
    durationMinutes: duration,
  };
}

/**
 * Whether an active appointment of either participant shares the interval.
 *
 * @param {{ date: string, start: number, duration: number, dentistId: number, patientId?: number, except?: number }} wanted
 */
function overlapsBooked({
  date,
  start,
  duration,
  dentistId,
  patientId,
  except,
}) {
  return appointmentsState.some((appt) => {
    if (appt.date !== date || appt.id === except) return false;
    if (appt.status === "CANCELLED") return false;
    if (appt.dentistId !== dentistId && appt.patientId !== patientId) {
      return false;
    }
    const other = toMinutes(appt.time);
    return (
      start < other + (appt.durationMinutes ?? 30) && other < start + duration
    );
  });
}

function createInitialAppointments() {
  const today = getClinicNow().isoDate;
  const nextDay = shiftWeekdays(today, 1);
  const laterDay = shiftWeekdays(today, 5);
  const pastDay1 = shiftWeekdays(today, -12);
  const pastDay2 = shiftWeekdays(today, -28);

  return [
    {
      id: 1,
      patientId: 1,
      dentistId: 2,
      date: "2026-12-01",
      time: "10:00",
      description: "Control",
      status: "SCHEDULED",
    },
    {
      id: 11,
      patientId: 4,
      dentistId: 2,
      date: nextDay,
      time: "10:30",
      description: "Control semestral",
      status: "SCHEDULED",
      treatmentId: 201,
      treatmentName: "Control",
      durationMinutes: 30,
    },
    {
      id: 12,
      patientId: 4,
      dentistId: 1,
      date: laterDay,
      time: "16:00",
      description: "Limpieza dental",
      status: "SCHEDULED",
    },
    {
      id: 13,
      patientId: 4,
      dentistId: 2,
      date: pastDay1,
      time: "09:30",
      description: "Consulta de rutina",
      status: "COMPLETED",
    },
    {
      id: 14,
      patientId: 4,
      dentistId: 1,
      date: pastDay2,
      time: "14:00",
      description: "Revisión",
      status: "CANCELLED",
    },
  ].map((appointment) => ({
    // Booked before treatments existed, unless it says otherwise.
    treatmentId: null,
    treatmentName: null,
    durationMinutes: 30,
    ...appointment,
  }));
}

/**
 * One 45-minute appointment and one from before treatments, today, tomorrow and
 * in the past, so that every list of every role shows both.
 */
function createMixedDurationAppointments() {
  const today = getClinicNow().isoDate;
  const days = [
    [today, "IN_PROGRESS", "SCHEDULED"],
    [shiftWeekdays(today, 1), "SCHEDULED", "SCHEDULED"],
    [shiftWeekdays(today, -3), "COMPLETED", "COMPLETED"],
  ];
  return days.flatMap(([date, longStatus, oldStatus], index) => [
    {
      id: 61 + index * 2,
      patientId: 4,
      dentistId: 2,
      date,
      time: "10:00",
      description: "Control semestral",
      status: longStatus,
      treatmentId: 202,
      treatmentName: "Limpieza",
      durationMinutes: 45,
    },
    {
      id: 62 + index * 2,
      patientId: 4,
      dentistId: 2,
      date,
      time: "11:00",
      description: "Consulta de rutina",
      status: oldStatus,
      treatmentId: null,
      treatmentName: null,
      durationMinutes: 30,
    },
  ]);
}

function dashboardSnapshot() {
  const active = appointmentsState
    .filter((a) => a.status === "SCHEDULED" || a.status === "IN_PROGRESS")
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const shared = (/** @type {Record<string, any>} */ a) => ({
    dentistId: a.dentistId,
    patientName: "Lucía Demo",
    date: a.date,
    time: a.time,
    treatmentName: a.treatmentName,
    durationMinutes: a.durationMinutes,
  });
  const count = (/** @type {string} */ status) =>
    appointmentsState.filter((a) => a.status === status).length;
  return {
    totalAppointments: appointmentsState.length,
    totalDentists: 2,
    totalPatients: 4,
    todayAppointments: 2,
    todayCancelledAppointments: 0,
    monthlyStats: [],
    upcomingAppointments: active.map((a) => ({
      ...shared(a),
      id: a.id,
      status: a.status,
      dentistName: "María González",
    })),
    statusBreakdown: ["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"].map(
      (status) => ({ status, count: count(status) }),
    ),
    dentistBreakdown: [
      {
        dentistId: 2,
        dentistName: "María González",
        count: appointmentsState.length,
      },
    ],
    dailyLoad: [],
    dailyLoadCapped: false,
    inProgressByDentist: active
      .filter((a) => a.status === "IN_PROGRESS")
      .map((a) => ({ ...shared(a), appointmentId: a.id })),
  };
}

// The temp-password user's state is deliberately left out: only
// /api/__test/reset-temp restores it, so that specs running in parallel workers
// cannot undo a password change in progress.
function resetTestState() {
  dentist2State = {
    id: 2,
    registrationNumber: 2002,
    firstName: "María",
    lastName: "González",
    email: "dentist@dentalclinic.com",
    specialties: [],
  };
  patientsState = createInitialPatients();
  appointmentsState = createInitialAppointments();
  nextAppointmentId = 100;
  emptyCatalogue = false;
  rejectNextSave = false;
  lastDentistUpdate = null;
  lastAppointmentUpdate = null;
}

resetTestState();

/** @type {Array<Record<string, any>>} */
let receptionistsState = [];
// Starts with the temporary password pending, like a new account.
let receptionMustChangePassword = true;

function receptionUser() {
  return {
    id: 20,
    firstName: "Rocío",
    lastName: "Sosa",
    email: "reception@dentalclinic.com",
    role: "RECEPTIONIST",
    mustChangePassword: receptionMustChangePassword,
  };
}

// Fictitious patients for the reception screens; no test changes them.
const receptionPatients = [
  {
    id: 1,
    firstName: "Juan",
    lastName: "Pérez",
    cardIdentity: 12345678,
    email: "juan@example.com",
    phone: "11 5555-0001",
  },
  {
    id: 2,
    firstName: "Julia",
    lastName: "Peralta",
    cardIdentity: 23456789,
    email: "julia@example.com",
    phone: null,
  },
  ...Array.from({ length: 11 }, (_, index) => ({
    id: 100 + index,
    firstName: "Marta",
    lastName: `Gómez ${index + 1}`,
    cardIdentity: 30000000 + index,
    email: `marta${index}@example.com`,
    phone: "11 5555-0100",
  })),
];

// Ignores case and accents, as the MySQL collation does.
const fold = (/** @type {string} */ value) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** @param {number} dni */
const maskDni = (dni) => `****${String(dni).slice(-4)}`;

/**
 * Stands in for `/api/reception/patients`. DNI 50000000 breaks the service.
 *
 * @param {import('http').ServerResponse} res
 * @param {string} path
 * @param {any} payload
 * @param {DeskSession} session
 */
function receptionPatientsApi(res, path, payload, session) {
  const send = (/** @type {number} */ status, /** @type {unknown} */ data) => {
    res.writeHead(status);
    res.end(JSON.stringify(data));
  };
  if (payload.cardIdentity === 50000000) {
    return send(500, { message: "boom" });
  }
  // DNI 42900000 stands for an account over its attempt limit.
  if (payload.cardIdentity === 42900000 && path !== "/api/reception/patients") {
    res.writeHead(429, { "Retry-After": "1800" });
    return res.end(JSON.stringify({ message: "Demasiados intentos" }));
  }
  const byDni = receptionPatients.find(
    (p) => p.cardIdentity === payload.cardIdentity,
  );

  if (path === "/api/reception/patients/search") {
    const startsWith = (
      /** @type {string} */ value,
      /** @type {string} */ prefix,
    ) => fold(value).startsWith(fold(prefix));
    const found = payload.cardIdentity
      ? receptionPatients.filter((p) => p === byDni)
      : receptionPatients.filter(
          (p) =>
            startsWith(p.firstName, payload.firstName) &&
            startsWith(p.lastName, payload.lastName),
        );
    return send(200, {
      results: found.slice(0, 10).map((p) => ({
        id: p.id,
        firstName: p.firstName,
        lastName: p.lastName,
        maskedCardIdentity: maskDni(p.cardIdentity),
        phoneMissing: !p.phone,
      })),
      hasMore: found.length > 10,
    });
  }

  if (path === "/api/reception/patients/identify") {
    const matches =
      byDni &&
      byDni.email === payload.email.toLowerCase() &&
      byDni.firstName.toLowerCase() === payload.firstName.toLowerCase() &&
      byDni.lastName.toLowerCase() === payload.lastName.toLowerCase();
    if (!matches) {
      return send(404, {
        message: "No pudimos confirmar la identidad con esos datos",
      });
    }
    session.identifiedPatients.add(byDni.id);
    return send(200, {
      id: byDni.id,
      firstName: byDni.firstName,
      lastName: byDni.lastName,
      maskedCardIdentity: maskDni(byDni.cardIdentity),
      phone: byDni.phone,
    });
  }

  if (byDni) {
    return send(409, {
      message:
        "No se puede completar el alta con estos datos. Derivá a administración",
    });
  }
  return send(201, {
    id: 500,
    firstName: payload.firstName,
    lastName: payload.lastName,
    email: payload.email,
    maskedCardIdentity: maskDni(payload.cardIdentity),
    temporaryPassword: "TempPass!54321",
  });
}

// Each browser login has its own patients, appointments and one-shot failures.
let deskSessionId = 0;
class DeskSession {
  /** @type {Set<number>} */
  identifiedPatients = new Set();
  /** @type {Map<number, any[]>} */
  deskBookings = new Map();
  /** @type {Set<string>} */
  rejectedDeskDates = new Set();
}
/** @type {Map<string, DeskSession>} */
const deskSessions = new Map();

/** @param {number} days calendar days from today at the clinic */
function clinicDay(days) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: CLINIC_TIME_ZONE,
  }).format(new Date(Date.now() + days * 24 * 60 * 60 * 1000));
}

/** Any day has the same three appointments, except weekends, which have none. */
function receptionAgenda(/** @type {string} */ date) {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const row = (
    /** @type {number} */ id,
    /** @type {string} */ time,
    /** @type {Record<string, unknown>} */ rest,
  ) => ({
    id,
    time,
    durationMinutes: 30,
    treatmentName: "Control",
    status: "SCHEDULED",
    dentistFirstName: "María",
    dentistLastName: "González",
    patientFirstName: "Juan",
    patientLastName: "Pérez",
    ...rest,
  });
  return {
    date,
    appointments:
      weekday === 0 || weekday === 6
        ? []
        : [
            row(1, "09:00", { status: "COMPLETED" }),
            row(2, "10:15", {
              status: "IN_PROGRESS",
              durationMinutes: 45,
              treatmentName: "Limpieza",
              dentistFirstName: "Carlos",
              dentistLastName: "Pérez",
              patientFirstName: "María de los Ángeles",
              patientLastName: "Fernández Etcheverry",
            }),
            row(3, "17:30", { treatmentName: null }),
          ],
  };
}

const deskDentists = [
  { id: 2, firstName: "Carlos", lastName: "Pérez" },
  { id: 1, firstName: "María", lastName: "González" },
];

const deskTreatments = [
  {
    id: 1,
    name: "Limpieza",
    specialty: { id: 1, name: "Odontología general" },
    durationMinutes: 45,
    dentists: deskDentists,
  },
  // Its first start is always under an hour away.
  {
    id: 2,
    name: "Evaluación general",
    specialty: { id: 1, name: "Odontología general" },
    durationMinutes: 30,
    dentists: [deskDentists[1]],
  },
];

/** @param {number} minutes */
const clock = (minutes) =>
  [Math.floor(minutes / 60), minutes % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");

/** Three quarter-hour starts on the day asked; 08:30 is taken on confirming. */
function deskSlots(/** @type {URLSearchParams} */ params) {
  const treatment = deskTreatments.find(
    (t) => String(t.id) === params.get("treatmentId"),
  );
  const asked = params.get("dentistId");
  const [hours, minutes] = (params.get("after") ?? "").split(":").map(Number);
  const start = params.get("after")
    ? hours * 60 + minutes + 15
    : params.get("period") === "AFTERNOON"
      ? 13 * 60
      : 8 * 60;
  return {
    durationMinutes: treatment?.durationMinutes,
    searchedUntil: clinicDay(30),
    options: [0, 15, 30].map((step) => ({
      date: params.get("afterDate") ?? params.get("from") ?? clinicDay(0),
      time: clock(start + step),
      lateNotice: treatment?.id === 2 && step === 0,
      dentists: (treatment?.dentists ?? []).filter(
        (d) => !asked || String(d.id) === asked,
      ),
    })),
  };
}

/** @param {number} id @param {any} payload @param {DeskSession} session @returns {[number, unknown]} */
function bookAtDesk(id, payload, session) {
  const { identifiedPatients, deskBookings, rejectedDeskDates } = session;
  if (!identifiedPatients.has(id)) {
    return [403, { message: "Identidad sin confirmar" }];
  }
  if (
    payload.treatmentId === 2 &&
    payload.time === "08:00" &&
    !payload.lateNoticeGiven
  ) {
    return [
      409,
      {
        message: "Falta avisar al paciente.",
        fieldErrors: { lateNoticeGiven: "Avisale al paciente." },
      },
    ];
  }
  if (payload.time === "08:30") {
    rejectedDeskDates.add(payload.date);
    return [
      409,
      { message: "El odontólogo ya tiene un turno en esa fecha y hora" },
    ];
  }
  const treatment = deskTreatments.find((t) => t.id === payload.treatmentId);
  const dentist = deskDentists.find((d) => d.id === payload.dentistId);
  const earlier = deskBookings.get(id) ?? [];
  const saved = {
    id: 900 + id * 10 + earlier.length,
    date: payload.date,
    time: payload.time,
    durationMinutes: treatment?.durationMinutes,
    treatmentName: treatment?.name,
    dentistFirstName: dentist?.firstName,
    dentistLastName: dentist?.lastName,
  };
  deskBookings.set(id, [...earlier, saved]);
  return [201, { id: saved.id }];
}

/** @param {number} id @param {DeskSession} session */
function receptionUpcoming(id, session) {
  const { identifiedPatients, deskBookings } = session;
  const patient = receptionPatients.find((p) => p.id === id);
  if (!patient || !identifiedPatients.has(id)) return null;
  return {
    firstName: patient.firstName,
    lastName: patient.lastName,
    maskedCardIdentity: maskDni(patient.cardIdentity),
    identifiedUntil: "10:30",
    secondsLeft: 1800,
    appointments: (deskBookings.get(id) ?? []).concat(
      [3, 40].map((days, index) => ({
        id: index + 1,
        date: clinicDay(days),
        time: "10:00",
        durationMinutes: 45,
        treatmentName: index ? null : "Limpieza",
        dentistFirstName: "Carlos",
        dentistLastName: "Pérez",
      })),
    ),
  };
}

/** @param {string | undefined} authHeader */
function resolveUserByAuthHeader(authHeader) {
  if (authHeader === "Bearer mock-admin-token") {
    return {
      id: 1,
      firstName: "Admin",
      lastName: "User",
      email: "admin@dentalclinic.com",
      role: "ADMIN",
      mustChangePassword: false,
    };
  }
  // An administrator whose dentists and specialties serve the catalogue specs.
  if (authHeader === "Bearer mock-catalogue-token") {
    return {
      id: 30,
      firstName: "Admin",
      lastName: "Catálogo",
      email: "catalogue@dentalclinic.com",
      role: "ADMIN",
      mustChangePassword: false,
    };
  }
  if (authHeader === "Bearer mock-dentist-token") {
    return {
      id: 2,
      firstName: dentist2State.firstName,
      lastName: dentist2State.lastName,
      email: dentist2State.email,
      role: "DENTIST",
      mustChangePassword: false,
    };
  }
  if (authHeader === "Bearer mock-reception-token") {
    return receptionUser();
  }
  // A receptionist that already changed the password; shares no state.
  if (
    authHeader === "Bearer mock-frontdesk-token" ||
    (authHeader &&
      deskSessions.has(authHeader) &&
      /^Bearer mock-frontdesk-token-\d+$/.test(authHeader))
  ) {
    return {
      id: 21,
      firstName: "Lara",
      lastName: "Vega",
      email: "frontdesk@dentalclinic.com",
      role: "RECEPTIONIST",
      mustChangePassword: false,
    };
  }
  if (authHeader === "Bearer mock-temp-token") {
    const tempPatient = patientsState[3];
    return {
      id: 3,
      firstName: String(tempPatient?.firstName ?? "Temp"),
      lastName: String(tempPatient?.lastName ?? "Patient"),
      email: "temp@dentalclinic.com",
      role: "PATIENT",
      mustChangePassword: tempMustChangePassword,
    };
  }
  if (authHeader === "Bearer mock-patient-token") {
    const mockPatient = patientsState[4];
    return {
      id: 4,
      firstName: String(mockPatient?.firstName ?? "Lucía"),
      lastName: String(mockPatient?.lastName ?? "Demo"),
      email: "patient@dentalclinic.com",
      role: "PATIENT",
      mustChangePassword: false,
    };
  }
  return null;
}

const catalogueSpecialties = [
  { id: 1, name: "Cirugía Oral", description: null },
  { id: 3, name: "Ortodoncia", description: null },
  { id: 4, name: "Periodoncia", description: null },
];
const catalogueDentists = [
  {
    id: 31,
    firstName: "María",
    lastName: "González",
    specialties: [catalogueSpecialties[1]],
  },
  {
    id: 32,
    firstName: "Nicolás",
    lastName: "Romero",
    specialties: [catalogueSpecialties[1]],
  },
  {
    id: 33,
    firstName: "Carlos",
    lastName: "Rodríguez",
    specialties: [catalogueSpecialties[0]],
  },
];
/** @type {Array<Record<string, any>>} */
let treatmentsState = [];

function seededTreatments() {
  return [
    [1, "Consulta de evaluación", [30], true, true, [33]],
    [1, "Extracción compleja", [60, 90], false, true, [33]],
    [3, "Colocación de aparatología", [90], false, true, [31, 32]],
    [3, "Consulta inicial", [30], true, true, [31]],
    [3, "Retiro de aparatología", [60], false, false, [31]],
    [4, "Tratamiento periodontal", [60], false, true, []],
  ].map(([specialty, name, durations, directBooking, active, ids], index) => ({
    id: index + 1,
    name,
    specialtyId: specialty,
    durations,
    directBooking,
    active,
    dentistIds: ids,
  }));
}

/** @param {any} treatment */
function treatmentResponse({ specialtyId, dentistIds, ...treatment }) {
  const specialty = catalogueSpecialties.find((s) => s.id === specialtyId);
  return {
    ...treatment,
    specialty: specialty && { id: specialty.id, name: specialty.name },
    dentists: catalogueDentists
      .filter((d) => dentistIds.includes(d.id))
      .map(({ id, firstName, lastName }) => ({ id, firstName, lastName })),
  };
}

/**
 * Stands in for the treatment catalogue and the reads its screens make, for the
 * catalogue administrator only. A treatment named "Falla" breaks the service.
 *
 * @param {import('http').ServerResponse} res
 * @param {string} method
 * @param {string} path
 * @param {string} body
 * @returns {boolean} whether it answered
 */
function catalogueApi(res, method, path, body) {
  const send = (
    /** @type {number} */ status,
    /** @type {unknown} */ data = undefined,
  ) => {
    res.writeHead(status);
    res.end(data === undefined ? "" : JSON.stringify(data));
    return true;
  };
  if (method === "GET" && path === "/api/dentists") {
    return send(200, catalogueDentists);
  }
  if (method === "GET" && path === "/api/specialties") {
    return send(200, catalogueSpecialties);
  }

  const link = /^\/api\/treatments\/(\d+)\/dentists\/(\d+)$/.exec(path);
  if (link) {
    const treatment = treatmentsState.find((t) => t.id === Number(link[1]));
    if (!treatment) return send(404, { message: "Prestación no encontrada" });
    const dentistId = Number(link[2]);
    treatment.dentistIds = treatment.dentistIds.filter(
      (/** @type {number} */ id) => id !== dentistId,
    );
    if (method === "PUT") treatment.dentistIds.push(dentistId);
    return send(204);
  }

  const one = /^\/api\/treatments\/(\d+)$/.exec(path);
  if (path !== "/api/treatments" && !one) return false;
  if (method === "GET") {
    return send(
      200,
      [...treatmentsState]
        .map(treatmentResponse)
        .sort(
          (a, b) =>
            String(a.specialty?.name).localeCompare(
              String(b.specialty?.name),
              "es",
            ) || a.name.localeCompare(b.name, "es"),
        ),
    );
  }

  const payload = JSON.parse(body);
  if (payload.name === "Falla") return send(500, { message: "boom" });
  if (payload.directBooking && payload.durations.length > 1) {
    return send(400, {
      message: "Una prestación con reserva directa admite una sola duración",
    });
  }
  const current = one && treatmentsState.find((t) => t.id === Number(one[1]));
  const specialtyId = current ? current.specialtyId : payload.specialtyId;
  const repeated = treatmentsState.some(
    (t) =>
      t !== current &&
      t.specialtyId === specialtyId &&
      fold(t.name) === fold(payload.name),
  );
  if (repeated) {
    return send(409, {
      message:
        "Ya existe una prestación con ese nombre en la especialidad. Usá otro nombre o editá la existente, aunque esté desactivada",
    });
  }
  if (current) {
    Object.assign(current, payload);
    return send(200, treatmentResponse(current));
  }
  const created = {
    ...payload,
    id: treatmentsState.length + 1,
    active: true,
    dentistIds: [],
  };
  treatmentsState.push(created);
  return send(201, treatmentResponse(created));
}

/** @type {Set<string>} */
const contractProblems = new Set();

const ERROR_NAMES = /** @type {Record<number, string>} */ ({
  400: "Datos inválidos",
  401: "No autenticado",
  403: "Acceso denegado",
  404: "Recurso no encontrado",
  409: "Recurso en uso",
  429: "Demasiadas solicitudes",
  500: "Error interno del servidor",
});

/**
 * Gives an error the fields every API error has, and notes each answer that the
 * API contract does not allow. The suite fails when there is one.
 *
 * @param {import('http').IncomingMessage} req
 * @param {import('http').ServerResponse} res
 */
function answerLikeTheApi(req, res) {
  const path = new URL(req.url || "", "http://localhost").pathname;
  if (!path.startsWith("/api/") || path.startsWith("/api/__test/")) return;
  const end = res.end.bind(res);
  res.end = /** @type {any} */ (
    (/** @type {string} */ text = "") => {
      const status = res.statusCode;
      const body =
        status < 400
          ? text
          : JSON.stringify({
              error: ERROR_NAMES[status],
              path,
              status,
              timestamp: new Date().toISOString(),
              ...JSON.parse(text),
            });
      for (const problem of contractDifferences(
        req.method ?? "GET",
        path,
        status,
        body,
      )) {
        contractProblems.add(problem);
      }
      return end(body);
    }
  );
}

const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (chunk) => {
    body += chunk;
  });

  req.on("end", () => {
    res.setHeader("Content-Type", "application/json");
    answerLikeTheApi(req, res);

    // Route matching
    const url = new URL(
      req.url || "",
      `http://${req.headers.host || "localhost"}`,
    );

    if (url.pathname === "/api/__test/contract-problems") {
      res.writeHead(200);
      res.end(JSON.stringify([...contractProblems].sort()));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/__test/reset") {
      resetTestState();
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/__test/reset-temp") {
      tempMustChangePassword = true;
      tempPassword = "Temp123!";
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    // Kept out of /api/__test/reset so parallel specs cannot undo it.
    if (
      req.method === "POST" &&
      url.pathname === "/api/__test/reset-reception"
    ) {
      receptionistsState = [];
      receptionMustChangePassword = true;
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    // `?seed=1` starts with a filled catalogue.
    if (
      req.method === "POST" &&
      url.pathname === "/api/__test/reset-catalogue"
    ) {
      treatmentsState = url.searchParams.has("seed") ? seededTreatments() : [];
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    // `?empty=1` leaves nothing to book; `?reject=1` fails the next save;
    // `?mixed=1` replaces the appointments with mixed durations.
    if (req.method === "POST" && url.pathname === "/api/__test/booking") {
      emptyCatalogue = url.searchParams.has("empty");
      rejectNextSave = url.searchParams.has("reject");
      if (url.searchParams.has("mixed")) {
        appointmentsState = createMixedDurationAppointments();
      }
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/__test/last-requests") {
      res.writeHead(200);
      res.end(JSON.stringify({ lastDentistUpdate, lastAppointmentUpdate }));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/auth/login") {
      try {
        const payload = JSON.parse(body);
        if (payload.email === "catalogue@dentalclinic.com") {
          res.writeHead(200);
          res.end(
            JSON.stringify({
              token: "mock-catalogue-token",
              ...resolveUserByAuthHeader("Bearer mock-catalogue-token"),
            }),
          );
          return;
        }
        if (payload.email === "frontdesk@dentalclinic.com") {
          const token = `mock-frontdesk-token-${++deskSessionId}`;
          deskSessions.set(`Bearer ${token}`, new DeskSession());
          res.writeHead(200);
          res.end(
            JSON.stringify({
              token,
              ...resolveUserByAuthHeader("Bearer mock-frontdesk-token"),
            }),
          );
          return;
        }
        if (payload.email === "reception@dentalclinic.com") {
          res.writeHead(200);
          res.end(
            JSON.stringify({
              token: "mock-reception-token",
              ...receptionUser(),
            }),
          );
        } else if (
          payload.email === "admin@dentalclinic.com" &&
          payload.password === "Admin123!"
        ) {
          res.writeHead(200);
          res.end(
            JSON.stringify({
              token: "mock-admin-token",
              role: "ADMIN",
              email: "admin@dentalclinic.com",
              firstName: "Admin",
              lastName: "User",
              id: 1,
              mustChangePassword: false,
            }),
          );
        } else if (
          payload.email === "dentist@dentalclinic.com" &&
          payload.password === "Dentist123!"
        ) {
          res.writeHead(200);
          res.end(
            JSON.stringify({
              token: "mock-dentist-token",
              role: "DENTIST",
              email: dentist2State.email,
              firstName: dentist2State.firstName,
              lastName: dentist2State.lastName,
              id: 2,
              mustChangePassword: false,
            }),
          );
        } else if (
          payload.email === "temp@dentalclinic.com" &&
          payload.password === tempPassword
        ) {
          res.writeHead(200);
          res.end(
            JSON.stringify({
              token: "mock-temp-token",
              role: "PATIENT",
              email: "temp@dentalclinic.com",
              firstName: String(patientsState[3]?.firstName ?? "Temp"),
              lastName: String(patientsState[3]?.lastName ?? "Patient"),
              id: 3,
              mustChangePassword: tempMustChangePassword,
            }),
          );
        } else if (
          payload.email === "patient@dentalclinic.com" &&
          payload.password === "Patient123!"
        ) {
          res.writeHead(200);
          res.end(
            JSON.stringify({
              token: "mock-patient-token",
              role: "PATIENT",
              email: "patient@dentalclinic.com",
              firstName: String(patientsState[4]?.firstName ?? "Lucía"),
              lastName: String(patientsState[4]?.lastName ?? "Demo"),
              id: 4,
              mustChangePassword: false,
            }),
          );
        } else {
          res.writeHead(401);
          res.end(JSON.stringify({ message: "Credenciales incorrectas" }));
        }
      } catch {
        res.writeHead(400);
        res.end(JSON.stringify({ message: "Bad Request" }));
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/auth/me") {
      const user = resolveUserByAuthHeader(req.headers.authorization);
      if (user) {
        // Exactly the public SessionProfileResponse fields — no token,
        // password, or authority ever leaves this endpoint.
        res.writeHead(200);
        res.end(JSON.stringify(user));
      } else {
        res.writeHead(401);
        res.end(JSON.stringify({ message: "Token inválido" }));
      }
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/auth/change-password") {
      const user = resolveUserByAuthHeader(req.headers.authorization);
      if (!user) {
        res.writeHead(401);
        res.end(JSON.stringify({ message: "Token inválido" }));
        return;
      }
      if (user.role === "RECEPTIONIST") {
        receptionMustChangePassword = false;
      }
      if (user.id === 3) {
        tempMustChangePassword = false;
        try {
          const payload = JSON.parse(body || "{}");
          if (typeof payload.newPassword === "string" && payload.newPassword) {
            tempPassword = payload.newPassword;
          }
        } catch {
          // ignore malformed payload in mock
        }
      }
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/auth/logout") {
      const user = resolveUserByAuthHeader(req.headers.authorization);
      if (!user) {
        res.writeHead(401);
        res.end(JSON.stringify({ message: "Token inválido" }));
        return;
      }
      res.writeHead(204);
      res.end();
      return;
    }

    // Public, like the backend. The mock runs as a normal (non demo) instance.
    if (req.method === "GET" && url.pathname === "/api/auth/demo-config") {
      res.writeHead(200);
      res.end(
        JSON.stringify({
          demoMode: false,
          demoResetEnabled: false,
          appointmentReasons: [],
        }),
      );
      return;
    }

    const user = resolveUserByAuthHeader(req.headers.authorization);
    if (!user && url.pathname.startsWith("/api/")) {
      res.writeHead(401);
      res.end(JSON.stringify({ message: "Token inválido" }));
      return;
    }

    if (
      req.headers.authorization === "Bearer mock-catalogue-token" &&
      catalogueApi(res, req.method ?? "GET", url.pathname, body)
    ) {
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/treatments/bookable") {
      if (user?.role === "RECEPTIONIST") {
        res.writeHead(403);
        res.end(JSON.stringify({ message: "Acceso denegado" }));
        return;
      }
      res.writeHead(200);
      res.end(JSON.stringify(user ? bookableFor(user) : []));
      return;
    }

    // Administration reads who performs a stored treatment.
    if (
      req.method === "GET" &&
      url.pathname === "/api/treatments" &&
      user?.role === "ADMIN"
    ) {
      res.writeHead(200);
      res.end(
        JSON.stringify(
          bookableTreatments.map((t) => ({
            id: t.id,
            name: t.name,
            specialty: bookingSpecialties.find((s) => s.id === t.specialty),
            durations: t.durations,
            directBooking: t.durations.length === 1,
            active: true,
            dentists: t.dentists.map((id) => ({
              id,
              firstName: id === 2 ? dentist2State.firstName : "Carlos",
              lastName: id === 2 ? dentist2State.lastName : "Pérez",
            })),
          })),
        ),
      );
      return;
    }

    const key = req.headers.authorization ?? "";
    const desk = deskSessions.get(key) ?? new DeskSession();
    if (url.pathname.startsWith("/api/reception/") && user) {
      deskSessions.set(key, desk);
    }
    const deskPath = url.pathname.match(
      /^\/api\/reception\/patients\/(\d+)\/(slots|appointments)$/,
    );
    const deskPatient = Number(deskPath?.[1]);
    if (user?.role === "RECEPTIONIST" || user?.role === "ADMIN") {
      /** @type {[number, unknown] | null} */
      let answer = null;
      if (req.method === "POST" && deskPath) {
        answer = bookAtDesk(deskPatient, JSON.parse(body || "{}"), desk);
      } else if (url.pathname === "/api/reception/treatments") {
        answer = [200, deskTreatments];
      } else if (
        deskPath?.[2] === "slots" &&
        desk.identifiedPatients.has(deskPatient)
      ) {
        const date = url.searchParams.get("from");
        const rejected = date && desk.rejectedDeskDates.delete(date);
        if (rejected && date === "2099-01-06") {
          answer = [200, { ...deskSlots(url.searchParams), options: [] }];
        } else if (rejected && date === "2099-01-07") {
          answer = [500, { message: "boom" }];
        } else {
          answer = [200, deskSlots(url.searchParams)];
        }
      }
      if (answer) {
        res.writeHead(answer[0]);
        res.end(JSON.stringify(answer[1]));
        return;
      }
    }

    if (req.method === "GET" && url.pathname.startsWith("/api/reception/")) {
      const match = url.pathname.match(
        /^\/api\/reception\/patients\/(\d+)\/appointments$/,
      );
      const answer =
        user?.role !== "RECEPTIONIST" && user?.role !== "ADMIN"
          ? null
          : match
            ? receptionUpcoming(Number(match[1]), desk)
            : receptionAgenda(url.searchParams.get("date") ?? clinicDay(0));
      res.writeHead(answer ? 200 : 403);
      res.end(JSON.stringify(answer ?? { message: "Identidad sin confirmar" }));
      return;
    }

    if (
      req.method === "POST" &&
      url.pathname.startsWith("/api/reception/patients")
    ) {
      if (user?.role !== "RECEPTIONIST" && user?.role !== "ADMIN") {
        res.writeHead(403);
        res.end(JSON.stringify({ message: "Acceso denegado" }));
        return;
      }
      receptionPatientsApi(res, url.pathname, JSON.parse(body || "{}"), desk);
      return;
    }

    const patientResetMatch = url.pathname.match(
      /^\/api\/patients\/(\d+)\/temporary-password$/,
    );
    if (patientResetMatch && req.method === "POST") {
      if (user?.role !== "ADMIN") {
        res.writeHead(403);
        res.end(JSON.stringify({ message: "Sin permisos" }));
        return;
      }
      const patient = patientsState[Number(patientResetMatch[1])];
      if (!patient) {
        res.writeHead(404);
        res.end(JSON.stringify({ message: "Paciente no encontrado" }));
        return;
      }
      res.writeHead(200, { "Cache-Control": "no-store" });
      res.end(
        JSON.stringify({
          id: patient.id,
          firstName: patient.firstName,
          lastName: patient.lastName,
          email: patient.email,
          temporaryPassword: "SyntheticReset123!",
        }),
      );
      return;
    }
    const resetMatch = url.pathname.match(
      /^\/api\/receptionists\/(\d+)\/temporary-password$/,
    );
    if (resetMatch && req.method === "POST") {
      const account = receptionistsState.find(
        (item) => item.id === Number(resetMatch[1]),
      );
      if (user?.role !== "ADMIN" || !account) {
        res.writeHead(user?.role === "ADMIN" ? 404 : 403);
        res.end(JSON.stringify({ message: "Acceso denegado" }));
        return;
      }
      res.writeHead(200);
      res.end(
        JSON.stringify({ ...account, temporaryPassword: "ResetPass!67890" }),
      );
      return;
    }

    if (url.pathname === "/api/receptionists") {
      if (user?.role !== "ADMIN") {
        res.writeHead(403);
        res.end(JSON.stringify({ message: "Acceso denegado" }));
        return;
      }
      if (req.method === "GET") {
        res.writeHead(200);
        res.end(JSON.stringify(receptionistsState));
        return;
      }
      const payload = JSON.parse(body || "{}");
      if (receptionistsState.some((item) => item.email === payload.email)) {
        res.writeHead(409);
        res.end(JSON.stringify({ message: "El email ya está registrado" }));
        return;
      }
      const created = {
        id: 30 + receptionistsState.length,
        firstName: payload.firstName,
        lastName: payload.lastName,
        email: payload.email,
      };
      receptionistsState.push(created);
      res.writeHead(201);
      res.end(
        JSON.stringify({ ...created, temporaryPassword: "TempPass!12345" }),
      );
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/dentists") {
      try {
        const payload = JSON.parse(body);
        const hasCustomPassword =
          typeof payload.password === "string" &&
          payload.password.trim().length > 0;
        res.writeHead(201);
        res.end(
          JSON.stringify({
            id: 99,
            registrationNumber: Number(payload.registrationNumber),
            firstName: payload.firstName,
            lastName: payload.lastName,
            email: payload.email,
            specialties: [],
            ...(hasCustomPassword
              ? {}
              : { temporaryPassword: "TempPass!12345" }),
          }),
        );
      } catch {
        res.writeHead(400);
        res.end(JSON.stringify({ message: "Bad Request" }));
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/dentists") {
      res.writeHead(200);
      res.end(
        JSON.stringify([
          {
            id: 1,
            registrationNumber: 1001,
            firstName: "Carlos",
            lastName: "Pérez",
            email: "carlos@dentalclinic.com",
            specialties: [],
          },
          dentist2State,
        ]),
      );
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/dentists/2") {
      res.writeHead(200);
      res.end(JSON.stringify(dentist2State));
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/specialties") {
      res.writeHead(200);
      res.end(JSON.stringify([]));
      return;
    }

    if (req.method === "PUT" && url.pathname === "/api/dentists/2") {
      try {
        const payload = JSON.parse(body);
        if (
          typeof payload.registrationNumber !== "string" ||
          !payload.registrationNumber ||
          typeof payload.email !== "string" ||
          !payload.email
        ) {
          res.writeHead(400);
          res.end(
            JSON.stringify({
              message: "registrationNumber y email deben ser strings",
            }),
          );
          return;
        }
        lastDentistUpdate = payload;
        dentist2State = {
          ...dentist2State,
          firstName: payload.firstName ?? dentist2State.firstName,
          lastName: payload.lastName ?? dentist2State.lastName,
          email: payload.email,
          registrationNumber: Number(payload.registrationNumber),
        };
        res.writeHead(200);
        res.end(JSON.stringify(dentist2State));
      } catch {
        res.writeHead(400);
        res.end(JSON.stringify({ message: "Bad Request" }));
      }
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/patients") {
      try {
        const payload = JSON.parse(body);
        const hasCustomPassword =
          typeof payload.password === "string" &&
          payload.password.trim().length > 0;
        res.writeHead(201);
        res.end(
          JSON.stringify({
            id: 99,
            firstName: payload.firstName,
            lastName: payload.lastName,
            email: payload.email,
            cardIdentity: payload.cardIdentity,
            phone: payload.phone,
            admissionDate: payload.admissionDate || "2026-01-10",
            ...(hasCustomPassword
              ? {}
              : { temporaryPassword: "TempPass!12345" }),
          }),
        );
      } catch {
        res.writeHead(400);
        res.end(JSON.stringify({ message: "Bad Request" }));
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/patients") {
      res.writeHead(200);
      res.end(
        JSON.stringify([
          {
            id: 1,
            firstName: "Juan",
            lastName: "Pérez",
            email: "juan@example.com",
            cardIdentity: 12345678,
            admissionDate: "2026-01-10",
          },
          {
            id: 2,
            firstName: "Ana",
            lastName: "López",
            email: "ana@example.com",
            cardIdentity: 87654321,
            admissionDate: "2026-02-15",
          },
        ]),
      );
      return;
    }

    const patientIdMatch = /^\/api\/patients\/(\d+)$/.exec(url.pathname);
    if (req.method === "GET" && patientIdMatch) {
      const targetId = Number(patientIdMatch[1]);
      if (
        user &&
        (user.role === "ADMIN" ||
          user.role === "DENTIST" ||
          (user.role === "PATIENT" && user.id === targetId))
      ) {
        const record = patientsState[targetId];
        if (!record) {
          res.writeHead(404);
          res.end(JSON.stringify({ message: "Paciente no encontrado" }));
          return;
        }
        res.writeHead(200);
        res.end(JSON.stringify(record));
        return;
      }
      res.writeHead(403);
      res.end(JSON.stringify({ message: "Acceso denegado" }));
      return;
    }

    if (req.method === "PUT" && patientIdMatch) {
      const targetId = Number(patientIdMatch[1]);
      if (
        !user ||
        !(
          user.role === "ADMIN" ||
          (user.role === "PATIENT" && user.id === targetId)
        )
      ) {
        res.writeHead(403);
        res.end(JSON.stringify({ message: "Acceso denegado" }));
        return;
      }
      const existing = patientsState[targetId];
      if (!existing) {
        res.writeHead(404);
        res.end(JSON.stringify({ message: "Paciente no encontrado" }));
        return;
      }
      try {
        const payload = JSON.parse(body);
        // A last name "Falla" is rejected, as an invalid one would be.
        if (payload.lastName === "Falla") {
          res.writeHead(400);
          res.end(
            JSON.stringify({
              message: "Datos inválidos",
              fieldErrors: { lastName: "El apellido no es válido" },
            }),
          );
          return;
        }
        const updated = {
          ...existing,
          firstName: payload.firstName ?? existing.firstName,
          lastName: payload.lastName ?? existing.lastName,
          email:
            user.role === "ADMIN"
              ? (payload.email ?? existing.email)
              : existing.email,
          cardIdentity:
            user.role === "ADMIN"
              ? (payload.cardIdentity ?? existing.cardIdentity)
              : existing.cardIdentity,
          admissionDate: payload.admissionDate ?? existing.admissionDate,
          // A blank phone keeps the stored one, as the API does.
          phone: payload.phone?.trim() || existing.phone,
          address: {
            .../** @type {any} */ (existing.address),
            ...payload.address,
          },
        };
        patientsState[targetId] = updated;
        res.writeHead(200);
        res.end(JSON.stringify(updated));
      } catch {
        res.writeHead(400);
        res.end(JSON.stringify({ message: "Bad Request" }));
      }
      return;
    }

    if (
      user?.role === "ADMIN" &&
      req.method === "GET" &&
      url.pathname === "/api/dashboard/snapshot"
    ) {
      res.writeHead(200);
      res.end(JSON.stringify(dashboardSnapshot()));
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/appointments") {
      if (!user) {
        res.writeHead(401);
        res.end(JSON.stringify({ message: "Token inválido" }));
        return;
      }
      const scoped = appointmentsState.filter((appt) => {
        if (user.role === "ADMIN") return true;
        if (user.role === "DENTIST") return appt.dentistId === user.id;
        return appt.patientId === user.id;
      });
      res.writeHead(200);
      res.end(JSON.stringify(scoped));
      return;
    }

    if (
      req.method === "GET" &&
      url.pathname === "/api/appointments/availability"
    ) {
      const dentistId = Number(url.searchParams.get("dentistId"));
      const date = (url.searchParams.get("date") || "").trim();
      if (
        !Number.isInteger(dentistId) ||
        dentistId <= 0 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date)
      ) {
        res.writeHead(400);
        res.end(
          JSON.stringify({
            message: "Seleccioná un odontólogo y una fecha válida.",
          }),
        );
        return;
      }
      const excluded = appointmentsState.find(
        (appt) => appt.id === Number(url.searchParams.get("appointmentId")),
      );
      const treatmentId = url.searchParams.get("treatmentId");
      if (!user || (!treatmentId && !excluded)) {
        res.writeHead(400);
        res.end(
          JSON.stringify({
            message: "Elegí una prestación o un turno para consultar horarios.",
          }),
        );
        return;
      }
      let duration = excluded?.durationMinutes ?? 30;
      if (treatmentId) {
        const choice = chooseTreatment(
          {
            treatmentId,
            durationMinutes: url.searchParams.get("durationMinutes"),
          },
          user,
          dentistId,
        );
        if ("status" in choice) {
          res.writeHead(choice.status);
          res.end(JSON.stringify({ message: choice.message }));
          return;
        }
        duration = choice.durationMinutes;
      }
      if (isWeekendIso(date)) {
        res.writeHead(200);
        res.end(JSON.stringify([]));
        return;
      }
      const clinicNow = getClinicNow();
      const patientId =
        user.role === "PATIENT"
          ? user.id
          : Number(url.searchParams.get("patientId")) || excluded?.patientId;
      const freeSlots = [];
      for (let m = 8 * 60; m + duration <= 18 * 60; m += 15) {
        if (date === clinicNow.isoDate && m <= clinicNow.minutesOfDay) continue;
        if (date < clinicNow.isoDate) continue;
        const wanted = { date, start: m, duration, dentistId, patientId };
        if (!overlapsBooked({ ...wanted, except: excluded?.id })) {
          freeSlots.push(toHHMM(m));
        }
      }
      res.writeHead(200);
      res.end(JSON.stringify(freeSlots));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/appointments") {
      try {
        const payload = JSON.parse(body);
        const targetPatientId =
          user?.role === "PATIENT" ? user.id : Number(payload.patientId);
        const targetDentistId =
          user?.role === "DENTIST" ? user.id : Number(payload.dentistId);
        const date = String(payload.date || "").trim();
        const time = String(payload.time || "").trim();
        const slotMin = toMinutes(time);
        if (
          !targetPatientId ||
          !targetDentistId ||
          !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          Number.isNaN(slotMin)
        ) {
          res.writeHead(400);
          res.end(
            JSON.stringify({ message: "Datos inválidos para crear el turno." }),
          );
          return;
        }
        if (!user || payload.treatmentId == null) {
          res.writeHead(400);
          res.end(
            JSON.stringify({
              message: "Elegí una prestación para reservar el turno.",
            }),
          );
          return;
        }
        const choice = chooseTreatment(payload, user, targetDentistId);
        if ("status" in choice) {
          res.writeHead(choice.status);
          res.end(JSON.stringify({ message: choice.message }));
          return;
        }
        if (
          rejectNextSave ||
          overlapsBooked({
            date,
            start: slotMin,
            duration: choice.durationMinutes,
            dentistId: targetDentistId,
            patientId: targetPatientId,
          })
        ) {
          rejectNextSave = false;
          res.writeHead(409);
          res.end(
            JSON.stringify({
              message: "El odontólogo ya tiene un turno en esa fecha y hora",
            }),
          );
          return;
        }
        const created = {
          ...choice,
          id: nextAppointmentId++,
          patientId: targetPatientId,
          dentistId: targetDentistId,
          date,
          time,
          description:
            typeof payload.description === "string" ? payload.description : "",
          status: "SCHEDULED",
        };
        appointmentsState.push(created);
        res.writeHead(201);
        res.end(JSON.stringify(created));
      } catch {
        res.writeHead(400);
        res.end(JSON.stringify({ message: "Bad Request" }));
      }
      return;
    }

    const cancelMatch = /^\/api\/appointments\/(\d+)\/cancel$/.exec(
      url.pathname,
    );
    if (req.method === "PATCH" && cancelMatch) {
      const targetId = Number(cancelMatch[1]);
      if (!user || user.role !== "PATIENT") {
        res.writeHead(403);
        res.end(JSON.stringify({ message: "Acceso denegado" }));
        return;
      }
      const appt = appointmentsState.find((item) => item.id === targetId);
      if (!appt) {
        res.writeHead(404);
        res.end(JSON.stringify({ message: "Turno no encontrado" }));
        return;
      }
      if (appt.patientId !== user.id) {
        res.writeHead(403);
        res.end(JSON.stringify({ message: "No podés cancelar este turno." }));
        return;
      }
      if (
        appt.status !== "SCHEDULED" ||
        Date.parse(`${appt.date}T${appt.time}:00-03:00`) - Date.now() <
          3_600_000
      ) {
        res.writeHead(409);
        res.end(
          JSON.stringify({
            message:
              "Falta menos de una hora para el turno: ya no podés cancelarlo desde la web. Comunicate con la clínica.",
          }),
        );
        return;
      }
      appt.status = "CANCELLED";
      res.writeHead(200);
      res.end(JSON.stringify(appt));
      return;
    }

    const oneMatch = /^\/api\/appointments\/(\d+)$/.exec(url.pathname);
    const stored =
      oneMatch &&
      appointmentsState.find((item) => item.id === Number(oneMatch[1]));

    if (req.method === "GET" && stored) {
      res.writeHead(200);
      res.end(JSON.stringify(stored));
      return;
    }

    if (req.method === "PUT" && stored && user) {
      try {
        const payload = JSON.parse(body);
        const reject = (
          /** @type {number} */ status,
          /** @type {string} */ message,
        ) => {
          res.writeHead(status);
          res.end(JSON.stringify({ message }));
        };
        if (payload.description === "TRIGGER_ERROR") {
          return reject(400, "Horario no disponible");
        }
        if (
          payload.dentistId === null ||
          payload.dentistId === undefined ||
          Array.isArray(payload.dentistId)
        ) {
          return reject(400, "dentistId inválido");
        }
        const keeps =
          payload.treatmentId == null &&
          payload.date === stored.date &&
          payload.time === stored.time &&
          payload.dentistId === stored.dentistId &&
          payload.patientId === stored.patientId;
        let choice = {
          treatmentId: stored.treatmentId,
          treatmentName: stored.treatmentName,
          durationMinutes: stored.durationMinutes ?? 30,
        };
        if (payload.treatmentId != null) {
          const next = chooseTreatment(payload, user, payload.dentistId);
          if ("status" in next) return reject(next.status, next.message);
          choice = next;
        } else if (!keeps && !stored.treatmentId) {
          return reject(400, "Elegí una prestación para modificar el turno.");
        }
        if (
          rejectNextSave ||
          (!keeps &&
            overlapsBooked({
              date: payload.date,
              start: toMinutes(payload.time),
              duration: choice.durationMinutes,
              dentistId: payload.dentistId,
              patientId: payload.patientId,
              except: stored.id,
            }))
        ) {
          rejectNextSave = false;
          return reject(
            409,
            "El odontólogo ya tiene un turno en esa fecha y hora",
          );
        }
        lastAppointmentUpdate = payload;
        // The appointment is not rewritten: other specs read the same row.
        res.writeHead(200);
        res.end(
          JSON.stringify({ ...stored, ...payload, ...choice, id: stored.id }),
        );
      } catch {
        res.writeHead(400);
        res.end(JSON.stringify({ message: "Bad Request" }));
      }
      return;
    }

    const statusMatch = /^\/api\/appointments\/(\d+)\/status$/.exec(
      url.pathname,
    );
    if (req.method === "PATCH" && statusMatch) {
      const targetId = Number(statusMatch[1]);
      if (!user || (user.role !== "ADMIN" && user.role !== "DENTIST")) {
        res.writeHead(403);
        res.end(JSON.stringify({ message: "Acceso denegado" }));
        return;
      }
      const appt = appointmentsState.find((item) => item.id === targetId);
      if (!appt) {
        res.writeHead(404);
        res.end(JSON.stringify({ message: "Turno no encontrado" }));
        return;
      }
      if (user.role === "DENTIST" && appt.dentistId !== user.id) {
        res.writeHead(403);
        res.end(JSON.stringify({ message: "No podés modificar este turno." }));
        return;
      }
      try {
        const payload = JSON.parse(body || "{}");
        const nextStatus = String(payload.status || "");
        /** @type {Record<string, string[]>} */
        const allowed = {
          SCHEDULED: ["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"],
          IN_PROGRESS: ["IN_PROGRESS", "COMPLETED", "CANCELLED"],
          COMPLETED: ["COMPLETED"],
          CANCELLED: ["CANCELLED"],
        };
        if (!allowed[appt.status]?.includes(nextStatus)) {
          res.writeHead(409);
          res.end(
            JSON.stringify({
              message: "Transición de estado no permitida.",
            }),
          );
          return;
        }
        if (nextStatus === "IN_PROGRESS" && appt.status !== "IN_PROGRESS") {
          const otherActive = appointmentsState.some(
            (item) =>
              item.id !== appt.id &&
              item.dentistId === appt.dentistId &&
              item.status === "IN_PROGRESS",
          );
          if (otherActive) {
            res.writeHead(409);
            res.end(
              JSON.stringify({
                message: "El odontólogo ya tiene un turno en curso",
              }),
            );
            return;
          }
        }
        appt.status = nextStatus;
        res.writeHead(200);
        res.end(JSON.stringify(appt));
      } catch {
        res.writeHead(400);
        res.end(JSON.stringify({ message: "Bad Request" }));
      }
      return;
    }

    // Default route
    res.writeHead(404);
    res.end(JSON.stringify({ message: "Not Found" }));
  });
});

server.listen(PORT, () => {
  console.log(`Mock backend listening on port ${PORT}`);
});
