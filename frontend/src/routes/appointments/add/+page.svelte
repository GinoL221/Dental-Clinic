<script>
  import { onMount, tick } from "svelte";
  import { enhance } from "$app/forms";
  import { afterNavigate } from "$app/navigation";
  import AppointmentReasonSelect from "#lib/components/AppointmentReasonSelect.svelte";
  import FormCard from "#lib/components/FormCard.svelte";
  import PatientPosterDate from "#lib/components/PatientPosterDate.svelte";
  import {
    formatClinicDateLong,
    formatDentistDisplayName,
    formatDentistSpecialties,
    getClinicTodayIso,
    getUpcomingClinicWeekdays,
    nextClinicWeekdayAfter,
  } from "#lib/utils/clinicClock.js";
  import {
    APPOINTMENT_HOURS_HELP,
    fieldErrorFor,
  } from "#lib/utils/formatters.js";
  import { validateBookingDate } from "#lib/utils/landingBooking.js";

  /** @type {import('./$types').PageData} */
  export let data;
  /** @type {import('./$types').ActionData} */
  export let form;

  let isSubmitting = false;
  let isMounted = false;
  /** @type {HTMLElement | null} */
  let formAlertEl = null;
  /** @type {HTMLElement | null} */
  let doneHeadingEl = null;

  /** @type {import('$app/forms').SubmitFunction} */
  function handleStaffEnhance() {
    isSubmitting = true;
    return async ({ update }) => {
      try {
        await update({ reset: false });
      } finally {
        isSubmitting = false;
      }
    };
  }

  // The booking may already exist, so sending again could duplicate it. Only
  // leaving this page (e.g. to check "Mis turnos") unlocks a new request.
  let bookingUncertain = Boolean(data.isPatient && form?.uncertain);
  $: if (data.isPatient && form?.uncertain) bookingUncertain = true;

  const clinicNow = data.clinicNowIso
    ? new Date(data.clinicNowIso)
    : new Date();
  const todayIso = getClinicTodayIso(clinicNow);
  const upcomingDays = getUpcomingClinicWeekdays(clinicNow, 8);
  const upcomingDayValues = new Set(upcomingDays.map((d) => d.value));

  /**
   * @param {any} dentist
   * @returns {string}
   */
  function formatDentistOption(dentist) {
    const specs = Array.isArray(dentist.specialties)
      ? dentist.specialties
          .map((/** @type {any} */ s) => s?.name)
          .filter(Boolean)
          .join(", ")
      : "";
    const base = `Dr/a. ${dentist.firstName} ${dentist.lastName}`;
    return specs
      ? `${base} — ${specs} (Mat. ${dentist.registrationNumber})`
      : `${base} (Mat. ${dentist.registrationNumber})`;
  }

  /**
   * @param {string} value
   * @returns {string}
   */
  function capitalize(value) {
    if (!value) return "";
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  $: fieldErrors = form?.fieldErrors;
  $: isDentistRole = data.user?.role === "DENTIST";
  $: lockedDentistId = isDentistRole
    ? data.initialDentistId
      ? String(data.initialDentistId)
      : data.user?.id != null
        ? String(data.user.id)
        : ""
    : "";

  let selectedPatientId = form?.oldData?.patientId
    ? String(form.oldData.patientId)
    : "";
  let selectedDentistId = form?.oldData?.dentistId
    ? String(form.oldData.dentistId)
    : data.initialDentistId
      ? String(data.initialDentistId)
      : data.user?.role === "DENTIST" && data.user?.id != null
        ? String(data.user.id)
        : "";

  /** @type {any} */
  let lastAppliedOldData = null;
  $: if (form?.oldData && form.oldData !== lastAppliedOldData) {
    // eslint-disable-next-line no-useless-assignment -- Svelte reactive $: block re-reads this guard on subsequent updates
    lastAppliedOldData = form.oldData;
    if (form.oldData.patientId != null) {
      selectedPatientId = String(form.oldData.patientId);
    }
    if (!isDentistRole && form.oldData.dentistId != null) {
      selectedDentistId = String(form.oldData.dentistId);
    }
    if (form.oldData.appointmentDate != null) {
      selectedDate = String(form.oldData.appointmentDate);
    }
    if (form.oldData.appointmentTime != null) {
      selectedTime = String(form.oldData.appointmentTime);
    }
  }

  $: if (
    isDentistRole &&
    lockedDentistId &&
    selectedDentistId !== lockedDentistId
  ) {
    selectedDentistId = lockedDentistId;
  }
  let selectedDate = form?.oldData?.appointmentDate
    ? String(form.oldData.appointmentDate)
    : data.initialDate || "";
  let selectedTime = form?.oldData?.appointmentTime
    ? String(form.oldData.appointmentTime)
    : "";
  let description = form?.oldData?.description
    ? String(form.oldData.description)
    : "";
  let otherDate =
    selectedDate && !upcomingDayValues.has(selectedDate) ? selectedDate : "";

  $: fromCover = Boolean(data.fromCover);

  let clientDentistError = "";
  let clientDayError = "";
  let clientTimeError = "";

  const initialPairMatches =
    Boolean(data.initialDentistId && data.initialDate) &&
    String(data.initialDentistId) === selectedDentistId &&
    data.initialDate === selectedDate;

  /** @type {string[]} */
  let slots =
    initialPairMatches && Array.isArray(data.initialSlots)
      ? data.initialSlots
      : [];
  let slotsError =
    initialPairMatches && data.initialSlotsError ? data.initialSlotsError : "";
  let slotsLoading = false;
  let lastRequestedPairKey =
    initialPairMatches &&
    (Array.isArray(data.initialSlots) || Boolean(data.initialSlotsError))
      ? `${selectedDentistId}|${selectedDate}`
      : "";
  /** @type {AbortController | null} */
  let slotsAbort = null;

  onMount(() => {
    isMounted = true;
    return () => {
      slotsAbort?.abort();
      slotsAbort = null;
    };
  });

  // Navigating to this route again (the top nav "Pedir turno") reuses the
  // component, so the previous booking's choices and slot list must be dropped.
  afterNavigate(({ type }) => {
    if (type === "enter" || !data.isPatient) return;

    slotsAbort?.abort();
    slotsAbort = null;
    lastRequestedPairKey = "";
    slotsLoading = false;
    slotsError = "";
    slots = [];

    selectedDentistId = data.initialDentistId
      ? String(data.initialDentistId)
      : "";
    selectedDate = data.initialDate || "";
    selectedTime = "";
    description = "";
    otherDate =
      selectedDate && !upcomingDayValues.has(selectedDate) ? selectedDate : "";
    clientDentistError = "";
    clientDayError = "";
    clientTimeError = "";

    // The reactive sync skips an unchanged pair, so ask for fresh slots here.
    if (
      selectedDentistId &&
      selectedDate &&
      !validateBookingDate(selectedDate, clinicNow)
    ) {
      void loadSlots(selectedDentistId, selectedDate, { force: true });
    }
  });

  /**
   * @param {string} dentistId
   * @param {string} dateIso
   * @param {{ force?: boolean; patientId?: string }} [options]
   */
  async function loadSlots(dentistId, dateIso, options = {}) {
    const patientId =
      !data.isPatient && options.patientId ? options.patientId : "";
    const key = data.isPatient
      ? `${dentistId}|${dateIso}`
      : `${dentistId}|${dateIso}|${patientId}`;
    if (!options.force && key === lastRequestedPairKey) return;

    slotsAbort?.abort();
    const controller = new AbortController();
    slotsAbort = controller;
    lastRequestedPairKey = key;
    slotsLoading = true;
    slotsError = "";

    try {
      const patientParam = patientId
        ? `&patientId=${encodeURIComponent(patientId)}`
        : "";
      const response = await fetch(
        `/api/appointments/availability?dentistId=${encodeURIComponent(dentistId)}&date=${encodeURIComponent(dateIso)}${patientParam}`,
        { signal: controller.signal },
      );

      if (!response.ok) {
        let message = "No pudimos consultar los horarios libres.";
        try {
          const payload = await response.json();
          if (typeof payload?.message === "string" && payload.message.trim()) {
            message = payload.message.trim();
          }
        } catch {
          // Keep generic safe fallback when error body is not JSON.
        }
        if (controller !== slotsAbort) return;
        slots = [];
        slotsError = message;
        if (data.isPatient) selectedTime = "";
        return;
      }

      const payload = await response.json();
      if (controller !== slotsAbort) return;

      if (
        !Array.isArray(payload) ||
        !payload.every((item) => typeof item === "string")
      ) {
        slots = [];
        slotsError =
          "No pudimos consultar los horarios libres en este momento.";
        if (data.isPatient) selectedTime = "";
        return;
      }

      slots = payload;
      slotsError = "";
      if (data.isPatient && selectedTime && !slots.includes(selectedTime)) {
        selectedTime = "";
      }
    } catch (err) {
      if (/** @type {any} */ (err)?.name === "AbortError") {
        return;
      }
      if (controller !== slotsAbort) return;
      slots = [];
      slotsError = "No pudimos consultar los horarios libres en este momento.";
      if (data.isPatient) selectedTime = "";
    } finally {
      if (controller === slotsAbort) {
        slotsLoading = false;
      }
    }
  }

  /**
   * @param {boolean} mounted
   * @param {boolean} isPatientRole
   * @param {string} currentPairKey
   * @param {string} dentistId
   * @param {string} dateIso
   * @param {string} patientId
   */
  function syncSlotsForPair(
    mounted,
    isPatientRole,
    currentPairKey,
    dentistId,
    dateIso,
    patientId,
  ) {
    if (!mounted) return;
    if (!currentPairKey) {
      slotsAbort?.abort();
      slotsAbort = null;
      lastRequestedPairKey = "";
      slotsLoading = false;
      slotsError = "";
      slots = [];
      if (isPatientRole) selectedTime = "";
      return;
    }
    if (currentPairKey === lastRequestedPairKey) return;
    void loadSlots(dentistId, dateIso, {
      force: true,
      patientId: isPatientRole ? "" : patientId,
    });
  }

  /**
   * @param {string} nextDate
   */
  function handleDateChange(nextDate) {
    selectedDate = nextDate;
    otherDate = nextDate && !upcomingDayValues.has(nextDate) ? nextDate : "";
    selectedTime = "";
    clientTimeError = "";
    clientDayError = nextDate ? validateBookingDate(nextDate, clinicNow) : "";
  }

  /**
   * @param {Event} event
   */
  function handleOtherDateInput(event) {
    const value = /** @type {HTMLInputElement} */ (event.currentTarget).value;
    otherDate = value;
    selectedDate = value;
    selectedTime = "";
    clientTimeError = "";
    clientDayError = value ? validateBookingDate(value, clinicNow) : "";
  }

  async function jumpToNextWeekday() {
    const nextDay = nextClinicWeekdayAfter(selectedDate);
    if (!nextDay) return;
    handleDateChange(nextDay);
    await tick();
    const target = /** @type {HTMLElement | null} */ (
      document.querySelector('input[name="timeChoice"]') ||
        document.getElementById("other-date")
    );
    target?.focus();
  }

  function validatePatientForm() {
    clientDentistError = selectedDentistId
      ? ""
      : "Elegí con quién querés atenderte.";
    clientDayError = validateBookingDate(selectedDate, clinicNow);
    clientTimeError =
      selectedTime && slots.includes(selectedTime)
        ? ""
        : "Elegí un horario libre.";

    if (clientDentistError) {
      void tick().then(() => {
        const el = /** @type {HTMLElement | null} */ (
          document.querySelector('input[name="dentistId"]')
        );
        el?.focus();
      });
      return false;
    }

    if (clientDayError) {
      void tick().then(() => {
        const el = /** @type {HTMLElement | null} */ (
          document.querySelector('input[name="dayChoice"]') ||
            document.getElementById("other-date")
        );
        el?.focus();
      });
      return false;
    }

    if (clientTimeError) {
      void tick().then(() => {
        const el = /** @type {HTMLElement | null} */ (
          document.querySelector('input[name="timeChoice"]') ||
            document.getElementById("other-date")
        );
        el?.focus();
      });
      return false;
    }

    return true;
  }

  /** @type {import('$app/forms').SubmitFunction} */
  function handlePatientSubmit({ cancel }) {
    if (bookingUncertain || isSubmitting || !validatePatientForm()) {
      cancel();
      return;
    }
    isSubmitting = true;
    return async ({ result, update }) => {
      try {
        // An "error" result means the answer never arrived (or was unreadable).
        const lostResponse = result.type === "error";
        if (
          lostResponse ||
          ((result.type === "success" || result.type === "failure") &&
            result.data?.uncertain)
        ) {
          bookingUncertain = true;
          // Reloading here could replace this warning with an error page.
          if (!lostResponse) {
            await update({ reset: false, refreshAll: false });
          }
          await tick();
          formAlertEl?.focus();
          return;
        }
        await update({ reset: false });
        const payload =
          result.type === "failure" || result.type === "success"
            ? /** @type {any} */ (result.data)
            : null;
        const isHandledError =
          result.type === "failure" ||
          (result.type === "success" && payload?.success === false);
        if (isHandledError) {
          if (payload?.conflict) {
            selectedTime = "";
            if (selectedDentistId && selectedDate && !dateProblem) {
              await loadSlots(selectedDentistId, selectedDate, { force: true });
            }
          }
          await tick();
          formAlertEl?.focus();
        } else if (result.type === "success") {
          // The confirmation replaces the form: start it from the top and
          // announce it. Runs after SvelteKit's own focus reset in update().
          await tick();
          window.scrollTo({ top: 0, behavior: "instant" });
          doneHeadingEl?.focus({ preventScroll: true });
        }
      } finally {
        isSubmitting = false;
      }
    };
  }

  $: selectedPatient = data.patients.find(function (/** @type {any} */ p) {
    return p.id === parseInt(selectedPatientId);
  });

  $: selectedDentist = data.dentists.find(
    (/** @type {any} */ d) => String(d.id) === selectedDentistId,
  );
  $: dateProblem = selectedDate
    ? validateBookingDate(selectedDate, clinicNow)
    : "";
  $: pairKey =
    selectedDentistId && selectedDate && !dateProblem
      ? data.isPatient
        ? `${selectedDentistId}|${selectedDate}`
        : `${selectedDentistId}|${selectedDate}|${selectedPatientId}`
      : "";
  $: syncSlotsForPair(
    isMounted,
    data.isPatient,
    pairKey,
    selectedDentistId,
    selectedDate,
    selectedPatientId,
  );

  $: morningSlots = slots.filter((t) => t < "12:00");
  $: afternoonSlots = slots.filter((t) => t >= "12:00");
  $: nextSuggestedDay =
    selectedDate && !dateProblem ? nextClinicWeekdayAfter(selectedDate) : "";

  $: dentistError =
    clientDentistError || fieldErrorFor(fieldErrors, "dentistId") || "";
  $: dayError = clientDayError || fieldErrorFor(fieldErrors, "date") || "";
  $: timeError = clientTimeError || fieldErrorFor(fieldErrors, "time") || "";
  $: reasonError = fieldErrorFor(fieldErrors, "description") || "";

  $: confirmedAppointment =
    data.isPatient && form?.success && form?.confirmedAppointment
      ? form.confirmedAppointment
      : null;
  $: confirmedDentist = confirmedAppointment
    ? data.dentists.find(
        (/** @type {any} */ d) =>
          String(d.id) === String(confirmedAppointment.dentistId),
      )
    : null;
  $: confirmedDetails = confirmedAppointment
    ? [
        formatDentistSpecialties(confirmedDentist),
        typeof confirmedAppointment.description === "string"
          ? confirmedAppointment.description.trim()
          : "",
      ]
        .filter(Boolean)
        .join(" · ") || "Turnos de 30 minutos."
    : "";
</script>

<svelte:head>
  <title
    >{data.isPatient
      ? confirmedAppointment
        ? "Turno confirmado | Dental Clinic"
        : "Pedir turno | Dental Clinic"
      : "Programar Turno | Dental Clinic"}</title
  >
</svelte:head>

{#if data.isPatient}
  {#if confirmedAppointment}
    <div class="patient-done">
      <div class="patient-poster">
        <div class="patient-wrap">
          <h1 bind:this={doneHeadingEl} tabindex="-1">
            {data.user?.firstName
              ? `¡Listo, ${data.user.firstName}! Tu turno está confirmado.`
              : "¡Listo! Tu turno está confirmado."}
          </h1>
          <PatientPosterDate
            date={confirmedAppointment.date}
            time={confirmedAppointment.time}
          />
        </div>
      </div>
      <div class="patient-strip">
        <div class="patient-wrap">
          <div>
            <h2>
              Con {formatDentistDisplayName(
                confirmedDentist ?? { id: confirmedAppointment.dentistId },
              )}
            </h2>
            <p>{confirmedDetails}</p>
          </div>
          <div class="patient-actions">
            <a href="/appointments" class="btn btn-primary">Ver mis turnos</a>
            <a href="/" class="patient-quiet-link">Volver al inicio</a>
          </div>
        </div>
      </div>
    </div>
  {:else}
    <div class="patient-page">
      <div class="patient-wrap">
        <div class="patient-page-head">
          <h1>Pedir turno</h1>
        </div>

        {#if fromCover && selectedDate && !dateProblem}
          <div class="patient-sheet patient-from-cover" role="status">
            <strong>Guardamos tu día:</strong>
            {formatClinicDateLong(selectedDate)}. Ahora elegí con quién y a qué
            hora.
          </div>
        {/if}

        <form
          method="POST"
          class="patient-booking"
          aria-label="Pedir turno"
          novalidate
          use:enhance={handlePatientSubmit}
        >
          <input type="hidden" name="patientId" value={data.user?.id || ""} />
          <input type="hidden" name="appointmentDate" value={selectedDate} />
          <input type="hidden" name="appointmentTime" value={selectedTime} />

          <div class="patient-sheet patient-steps">
            <fieldset
              class="patient-fieldset"
              aria-describedby={dentistError ? "e-dentist" : undefined}
            >
              <legend class="patient-legend">Con quién</legend>
              <div class="patient-people">
                {#each data.dentists as dentist (dentist.id)}
                  {@const specs = formatDentistSpecialties(dentist)}
                  <label class="patient-choice">
                    <input
                      type="radio"
                      name="dentistId"
                      value={String(dentist.id)}
                      checked={selectedDentistId === String(dentist.id)}
                      on:change={() => {
                        selectedDentistId = String(dentist.id);
                        selectedTime = "";
                        clientDentistError = "";
                        clientTimeError = "";
                      }}
                    />
                    <strong>{formatDentistDisplayName(dentist)}</strong>
                    {#if specs}
                      <small>{specs}</small>
                    {/if}
                  </label>
                {/each}
              </div>
              {#if dentistError}
                <p id="e-dentist" class="patient-field-error">
                  <i class="bi bi-exclamation-circle" aria-hidden="true"></i>
                  {dentistError}
                </p>
              {/if}
            </fieldset>

            <div>
              <fieldset
                class="patient-fieldset"
                aria-describedby={dayError ? "e-day" : undefined}
              >
                <legend class="patient-legend">Qué día</legend>
                <div class="patient-days">
                  {#each upcomingDays as day (day.value)}
                    <label class="patient-choice patient-day">
                      <input
                        type="radio"
                        name="dayChoice"
                        value={day.value}
                        checked={selectedDate === day.value}
                        aria-label={day.longLabel}
                        on:change={() => handleDateChange(day.value)}
                      />
                      <span aria-hidden="true">{day.shortWeekday}</span>
                      <b aria-hidden="true">{day.dayNumber}</b>
                      <span aria-hidden="true">{day.shortMonth}</span>
                    </label>
                  {/each}
                </div>
              </fieldset>

              <div class="patient-other-day">
                <label for="other-date">Otra fecha</label>
                <input
                  class="patient-input"
                  type="date"
                  id="other-date"
                  name="otherDate"
                  min={todayIso}
                  value={otherDate}
                  aria-invalid={dayError ? "true" : "false"}
                  aria-describedby={dayError ? "e-day" : undefined}
                  on:input={handleOtherDateInput}
                />
              </div>

              {#if dayError}
                <p id="e-day" class="patient-field-error">
                  <i class="bi bi-exclamation-circle" aria-hidden="true"></i>
                  {dayError}
                </p>
              {/if}
            </div>

            <fieldset
              class="patient-fieldset"
              aria-describedby={timeError ? "e-time" : undefined}
            >
              <legend class="patient-legend">A qué hora</legend>
              {#if !selectedDentistId || !selectedDate || dateProblem}
                <p class="patient-blank mb-0">
                  Elegí con quién y qué día para ver los horarios libres.
                </p>
              {:else if slotsLoading}
                <div role="status" aria-live="polite">
                  <p class="patient-help mb-2">Buscando horarios libres…</p>
                  <div class="patient-skeleton" aria-hidden="true"></div>
                </div>
              {:else if slotsError}
                <div class="alert alert-danger mb-0" role="alert">
                  <p class="mb-2">{slotsError}</p>
                  <button
                    type="button"
                    class="btn btn-outline-primary"
                    on:click={() =>
                      loadSlots(selectedDentistId, selectedDate, {
                        force: true,
                      })}
                  >
                    Reintentar
                  </button>
                </div>
              {:else if slots.length === 0}
                <div class="patient-blank" role="status">
                  <p class="mb-0">
                    <strong>No quedan horarios libres ese día.</strong> Probá otra
                    fecha u otra persona del equipo.
                  </p>
                  {#if nextSuggestedDay}
                    <button
                      type="button"
                      class="btn btn-outline-primary"
                      on:click={jumpToNextWeekday}
                    >
                      Ver el {formatClinicDateLong(nextSuggestedDay)}
                    </button>
                  {/if}
                </div>
              {:else}
                <p class="patient-help mb-3">
                  Solo ves horarios libres, sin cruces con tus otros turnos.
                  Cada turno dura 30 minutos.
                </p>
                {#if morningSlots.length > 0}
                  <p class="patient-slot-title">A la mañana</p>
                  <div class="patient-times">
                    {#each morningSlots as slot (slot)}
                      <label class="patient-choice">
                        <input
                          type="radio"
                          name="timeChoice"
                          value={slot}
                          checked={selectedTime === slot}
                          on:change={() => {
                            selectedTime = slot;
                            clientTimeError = "";
                          }}
                        />
                        {slot}
                      </label>
                    {/each}
                  </div>
                {/if}
                {#if afternoonSlots.length > 0}
                  <p class="patient-slot-title">A la tarde</p>
                  <div class="patient-times">
                    {#each afternoonSlots as slot (slot)}
                      <label class="patient-choice">
                        <input
                          type="radio"
                          name="timeChoice"
                          value={slot}
                          checked={selectedTime === slot}
                          on:change={() => {
                            selectedTime = slot;
                            clientTimeError = "";
                          }}
                        />
                        {slot}
                      </label>
                    {/each}
                  </div>
                {/if}
              {/if}

              {#if timeError}
                <p id="e-time" class="patient-field-error">
                  <i class="bi bi-exclamation-circle" aria-hidden="true"></i>
                  {timeError}
                </p>
              {/if}
            </fieldset>

            <div>
              <label class="form-label fw-bold" for="description">
                Motivo <span class="patient-help">(opcional)</span>
              </label>
              {#if data.demo?.demoMode}
                <AppointmentReasonSelect
                  class="patient-input"
                  reasons={data.demo.appointmentReasons}
                  bind:value={description}
                  invalid={Boolean(reasonError)}
                  describedby={reasonError ? "description-error" : undefined}
                />
              {:else}
                <textarea
                  class="patient-input patient-textarea"
                  id="description"
                  name="description"
                  maxlength="500"
                  rows="3"
                  bind:value={description}
                  aria-invalid={reasonError ? "true" : "false"}
                  aria-describedby={reasonError
                    ? "description-error reason-help"
                    : "reason-help"}></textarea>
                <p class="patient-help mt-2" id="reason-help">
                  Hasta 500 caracteres.
                </p>
              {/if}
              {#if reasonError}
                <p id="description-error" class="patient-field-error">
                  <i class="bi bi-exclamation-circle" aria-hidden="true"></i>
                  {reasonError}
                </p>
              {/if}
            </div>
          </div>

          <aside class="patient-summary" aria-label="Resumen de tu turno">
            <div id="form-alert" bind:this={formAlertEl} tabindex="-1">
              {#if bookingUncertain}
                <div class="alert alert-warning mb-0" role="alert">
                  <p class="mb-2">
                    <i class="bi bi-exclamation-triangle" aria-hidden="true"
                    ></i>
                    <strong>No sabemos si el turno se guardó</strong>
                  </p>
                  <p>
                    Para no reservar dos veces, revisá tu lista antes de volver
                    a pedirlo.
                  </p>
                  <a href="/appointments" class="btn btn-primary">
                    Revisar Mis turnos
                  </a>
                </div>
              {:else if form?.conflict}
                <div class="alert alert-warning mb-0" role="alert">
                  <strong>Ese horario se acaba de ocupar</strong>
                  <p class="mb-0">
                    {#if slotsLoading}
                      Estamos actualizando la lista de horarios libres.
                    {:else if slotsError}
                      No pudimos actualizar la lista de horarios libres.
                    {:else}
                      Elegí otro. La lista de horarios libres ya está
                      actualizada.
                    {/if}
                  </p>
                </div>
              {:else if form?.error}
                <div class="alert alert-danger mb-0" role="alert">
                  {form.error}
                </div>
              {/if}
            </div>

            <h2 class="h4 fw-bold mb-0">Tu turno</h2>
            <div aria-live="polite">
              <p class="patient-summary-date mb-2">
                {selectedDate && !dateProblem
                  ? capitalize(formatClinicDateLong(selectedDate))
                  : "Falta elegir el día"}
              </p>
              {#if selectedTime}
                <p class="patient-summary-big mb-2">{selectedTime}</p>
              {:else}
                <p class="mb-2">Falta elegir la hora</p>
              {/if}
              <p class="mb-0">
                {selectedDentist
                  ? `Con ${formatDentistDisplayName(selectedDentist)}`
                  : "Falta elegir con quién"}
              </p>
            </div>

            <button
              type="submit"
              class="btn btn-primary poster-btn-lg"
              disabled={isSubmitting || bookingUncertain}
            >
              {isSubmitting ? "Confirmando…" : "Confirmar turno"}
            </button>
          </aside>
        </form>
      </div>
    </div>
  {/if}
{:else}
  <FormCard
    title="Programar turno"
    subtitle="Programar un nuevo turno"
    error={form?.error}
    fieldErrors={form?.fieldErrors}
    backHref="/appointments"
    backLabel={isDentistRole
      ? "Volver a la agenda"
      : "Volver a la lista de turnos"}
  >
    <form method="POST" class="auth-form" use:enhance={handleStaffEnhance}>
      <p class="auth-required-legend">
        Los campos marcados con <span aria-hidden="true">*</span> son obligatorios.
      </p>

      <!-- Seleccionar Paciente -->
      <div class="mb-3">
        <label for="patientSelect" class="form-label"
          >Seleccionar Paciente <span aria-hidden="true">*</span></label
        >
        <select
          class="form-select auth-input"
          class:is-invalid={Boolean(fieldErrorFor(fieldErrors, "patientId"))}
          id="patientSelect"
          name="patientId"
          bind:value={selectedPatientId}
          aria-invalid={fieldErrorFor(fieldErrors, "patientId")
            ? "true"
            : undefined}
          aria-describedby={fieldErrorFor(fieldErrors, "patientId")
            ? "patientId-error patientSelect-help"
            : "patientSelect-help"}
          required
        >
          <option value="" disabled>Elegí un paciente</option>
          {#each data.patients as patient (patient.id)}
            <option value={String(patient.id)}>
              {patient.firstName}
              {patient.lastName} - {patient.email}
            </option>
          {/each}
        </select>
        {#if fieldErrorFor(fieldErrors, "patientId")}
          <p id="patientId-error" class="field-error">
            {fieldErrorFor(fieldErrors, "patientId")}
          </p>
        {/if}
        <div id="patientSelect-help" class="auth-help-text">
          Elegí el usuario que será el paciente para este turno.
        </div>
      </div>

      <!-- Información del paciente seleccionado -->
      {#if selectedPatient}
        <div id="patientInfoFields" class="auth-info-summary">
          <div class="row g-2">
            <div class="col-sm-6">
              <span class="auth-info-label">Nombre</span>
              <div>{selectedPatient.firstName}</div>
            </div>
            <div class="col-sm-6">
              <span class="auth-info-label">Apellido</span>
              <div>{selectedPatient.lastName}</div>
            </div>
            <div class="col-12">
              <span class="auth-info-label">Email</span>
              <div>{selectedPatient.email}</div>
            </div>
          </div>
        </div>
      {/if}

      <!-- Seleccionar Odontólogo -->
      <div class="row">
        <div class="col-md-12 mb-3">
          <label for="dentistId" class="form-label"
            >Odontólogo <span aria-hidden="true">*</span></label
          >
          {#if isDentistRole}
            <input type="hidden" name="dentistId" value={selectedDentistId} />
          {/if}
          <select
            class="form-select auth-input"
            class:is-invalid={Boolean(fieldErrorFor(fieldErrors, "dentistId"))}
            id="dentistId"
            name={isDentistRole ? undefined : "dentistId"}
            bind:value={selectedDentistId}
            disabled={isDentistRole}
            aria-invalid={fieldErrorFor(fieldErrors, "dentistId")
              ? "true"
              : undefined}
            aria-describedby={[
              fieldErrorFor(fieldErrors, "dentistId")
                ? "dentistId-error"
                : null,
              isDentistRole ? "dentistId-role-note" : null,
            ]
              .filter(Boolean)
              .join(" ") || undefined}
            required
          >
            <option value="" disabled>Elegí un odontólogo</option>
            {#each data.dentists as dentist (dentist.id)}
              <option value={String(dentist.id)}>
                {formatDentistOption(dentist)}
              </option>
            {/each}
          </select>
          {#if isDentistRole}
            <div id="dentistId-role-note" class="auth-help-text">
              Este turno quedará asignado a tu agenda.
            </div>
          {/if}
          {#if fieldErrorFor(fieldErrors, "dentistId")}
            <p id="dentistId-error" class="field-error">
              {fieldErrorFor(fieldErrors, "dentistId")}
            </p>
          {/if}
        </div>
      </div>

      <!-- Fecha y Hora -->
      <div class="row">
        <div class="col-md-6 mb-2">
          <label for="appointmentDate" class="form-label"
            >Fecha <span aria-hidden="true">*</span></label
          >
          <input
            type="date"
            class="form-control auth-input"
            class:is-invalid={Boolean(fieldErrorFor(fieldErrors, "date"))}
            id="appointmentDate"
            name="appointmentDate"
            min={todayIso}
            bind:value={selectedDate}
            aria-invalid={fieldErrorFor(fieldErrors, "date")
              ? "true"
              : undefined}
            aria-describedby={fieldErrorFor(fieldErrors, "date")
              ? "appointmentDate-error appointment-hours-help"
              : "appointment-hours-help"}
            required
          />
          {#if fieldErrorFor(fieldErrors, "date")}
            <p id="appointmentDate-error" class="field-error">
              {fieldErrorFor(fieldErrors, "date")}
            </p>
          {/if}
        </div>
        <div class="col-md-6 mb-2">
          <label for="appointmentTime" class="form-label"
            >Hora <span aria-hidden="true">*</span></label
          >
          <input
            type="time"
            class="form-control auth-input"
            class:is-invalid={Boolean(fieldErrorFor(fieldErrors, "time"))}
            id="appointmentTime"
            name="appointmentTime"
            min="08:00"
            max="17:30"
            step="1800"
            bind:value={selectedTime}
            aria-invalid={fieldErrorFor(fieldErrors, "time")
              ? "true"
              : undefined}
            aria-describedby={fieldErrorFor(fieldErrors, "time")
              ? "appointmentTime-error appointment-hours-help"
              : "appointment-hours-help"}
            required
          />
          {#if fieldErrorFor(fieldErrors, "time")}
            <p id="appointmentTime-error" class="field-error">
              {fieldErrorFor(fieldErrors, "time")}
            </p>
          {/if}
        </div>
      </div>
      <div id="appointment-hours-help" class="auth-help-text mb-3">
        {APPOINTMENT_HOURS_HELP}
      </div>

      {#if selectedDentistId && selectedDate}
        <div class="auth-staff-slots mb-3" aria-live="polite">
          <div class="auth-staff-slots-head">
            <span class="auth-info-label mb-0">Horarios libres (30 min)</span>
            {#if !dateProblem && !slotsLoading && !slotsError}
              <span class="auth-staff-slots-count">
                {slots.length}
                {slots.length === 1 ? "disponible" : "disponibles"}
              </span>
            {/if}
          </div>
          {#if dateProblem}
            <p class="auth-help-text mb-0">{dateProblem}</p>
          {:else if slotsLoading}
            <p class="auth-help-text mb-0">Buscando horarios libres...</p>
          {:else if slotsError}
            <div class="auth-staff-slots-error">
              <span class="auth-help-text mb-0">{slotsError}</span>
              <button
                type="button"
                class="btn btn-sm btn-outline-primary"
                on:click={() =>
                  void loadSlots(selectedDentistId, selectedDate, {
                    force: true,
                    patientId: selectedPatientId,
                  })}
              >
                Reintentar
              </button>
            </div>
          {:else if slots.length === 0}
            <p class="auth-help-text mb-0">
              No quedan horarios libres de 30 minutos para ese día.
            </p>
          {:else}
            <div
              class="auth-slot-grid"
              role="group"
              aria-label="Horarios libres disponibles"
            >
              {#each slots as slot (slot)}
                <button
                  type="button"
                  class="auth-slot-chip"
                  aria-pressed={selectedTime === slot}
                  on:click={() => {
                    selectedTime = slot;
                  }}
                >
                  {slot}
                </button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}

      <!-- Descripción -->
      <div class="mb-3">
        <label for="description" class="form-label">Descripción / Motivo</label>
        {#if data.demo?.demoMode}
          <AppointmentReasonSelect
            class="form-select auth-input"
            reasons={data.demo.appointmentReasons}
            value={form?.oldData?.description ?? ""}
            invalid={Boolean(fieldErrorFor(fieldErrors, "description"))}
            describedby={fieldErrorFor(fieldErrors, "description")
              ? "description-error"
              : undefined}
          />
        {:else}
          <textarea
            class="form-control auth-input"
            class:is-invalid={Boolean(
              fieldErrorFor(fieldErrors, "description"),
            )}
            id="description"
            name="description"
            rows="3"
            placeholder="Ingresá el motivo de la consulta"
            value={form?.oldData?.description ?? ""}
            aria-invalid={fieldErrorFor(fieldErrors, "description")
              ? "true"
              : undefined}
            aria-describedby={fieldErrorFor(fieldErrors, "description")
              ? "description-error"
              : undefined}></textarea>
        {/if}
        {#if fieldErrorFor(fieldErrors, "description")}
          <p id="description-error" class="field-error">
            {fieldErrorFor(fieldErrors, "description")}
          </p>
        {/if}
      </div>

      <div class="auth-actions">
        <a href="/appointments" class="btn btn-outline-primary">Cancelar</a>
        <button
          type="submit"
          class="btn auth-btn-primary"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Guardando..." : "Programar Turno"}
        </button>
      </div>
    </form>
  </FormCard>
{/if}

<style>
  #form-alert {
    scroll-margin-top: calc(var(--header-h) + var(--s-4));
  }

  #form-alert:focus:not(:empty) {
    outline: var(--b-3) solid var(--ink);
    outline-offset: 2px;
    border-radius: var(--r-2);
  }
</style>
