<script>
  import { onMount, tick } from "svelte";
  import { enhance } from "$app/forms";
  import { afterNavigate, refreshAll } from "$app/navigation";
  import DurationChoice from "#lib/components/DurationChoice.svelte";
  import StaffSlots from "#lib/components/StaffSlots.svelte";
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
  import {
    availabilityUrl,
    durationFor,
    formatTimeRange,
    groupBySpecialty,
    latestStart,
    slotAnnouncement,
  } from "#lib/utils/booking.js";
  import { createKeepingEnhance } from "#lib/utils/keepingEnhance.js";
  import { unseenBooking } from "#lib/utils/pendingBooking.js";
  import { createSlotLoader, noSlots } from "#lib/utils/slotLoader.js";
  import { formatDurations } from "#lib/utils/treatments.js";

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

  const UNCONFIRMED_MESSAGE =
    "No pudimos confirmar si el turno se guardó. Revisá la lista de turnos antes de volver a intentarlo.";

  /** @type {HTMLElement | null} */
  let errorBanner = null;
  let lost = false;
  // From sending until the answer: earlier messages no longer apply.
  let stale = false;

  // The booking may already exist, so sending again could duplicate it. Only
  // leaving this page (e.g. to check "Mis turnos") unlocks a new request.
  let bookingUncertain = Boolean(data.isPatient && form?.uncertain);
  $: if (data.isPatient && form?.uncertain) bookingUncertain = true;

  // A booking sent from a form that was left behind. While it is unanswered, or
  // unless it was clearly rejected, another one could book twice.
  let sentFromThisForm = false;
  $: unseen =
    data.isPatient && $unseenBooking?.userId === data.user?.id
      ? $unseenBooking
      : null;
  $: waitingForEarlier = Boolean(unseen?.waiting) && !sentFromThisForm;
  $: if (unseen && !unseen.waiting) {
    bookingUncertain = true;
    unseenBooking.set(null);
  }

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

  $: feedback = stale ? null : form;
  $: fieldErrors = feedback?.fieldErrors;
  $: isDentistRole = data.user?.role === "DENTIST";
  $: lockedDentistId = isDentistRole
    ? data.initialDentistId
      ? String(data.initialDentistId)
      : data.user?.id != null
        ? String(data.user.id)
        : ""
    : "";
  /** @type {any[]} */
  $: treatments = data.treatments ?? [];
  $: specialties = groupBySpecialty(treatments);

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
  let selectedTreatmentId = String(form?.oldData?.treatmentId ?? "");
  let selectedDuration = String(form?.oldData?.durationMinutes ?? "");

  /** @type {any} */
  let lastAppliedOldData = null;
  // Only a page rendered with a rejected answer brings the sent values back.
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

  $: treatment = treatments.find((t) => String(t.id) === selectedTreatmentId);
  $: duration = durationFor(treatment, selectedDuration);

  /** @param {any} listed @returns {any} the full record, when known */
  function dentistRecord(listed) {
    return (
      data.dentists.find((/** @type {any} */ d) => d.id === listed.id) ?? listed
    );
  }

  // Only the professionals who perform the chosen treatment.
  $: dentistOptions = treatment
    ? treatment.dentists.map(dentistRecord)
    : isDentistRole
      ? data.dentists.filter(
          (/** @type {any} */ d) => String(d.id) === lockedDentistId,
        )
      : [];

  /** Keeps every later choice that stays valid. @param {string} id */
  function chooseTreatment(id) {
    selectedTreatmentId = id;
    selectedDuration = "";
    clientTreatmentError = "";
    clientDurationError = "";
    const next = treatments.find((t) => String(t.id) === id);
    if (
      !isDentistRole &&
      next &&
      !next.dentists.some(
        (/** @type {any} */ d) => String(d.id) === selectedDentistId,
      )
    ) {
      selectedDentistId = "";
    }
  }

  $: fromCover = Boolean(data.fromCover);

  let clientTreatmentError = "";
  let clientDentistError = "";
  let clientDayError = "";
  let clientTimeError = "";
  let clientDurationError = "";

  let slotState = noSlots();
  let droppedTime = "";
  const slotLoader = createSlotLoader((next) => {
    slotState = next;
    droppedTime = "";
    if (next.error && data.isPatient) selectedTime = "";
    if (
      next.ready &&
      selectedTime &&
      !next.slots.includes(selectedTime) &&
      !validateBookingDate(selectedDate, clinicNow)
    ) {
      droppedTime = selectedTime;
      selectedTime = "";
    }
  });

  /**
   * Everything the patient chose. `bookingUncertain` is not a choice: it stays,
   * so a booking that may exist keeps the form locked.
   */
  function clearChoices() {
    slotLoader.sync("");
    selectedTreatmentId = "";
    selectedDuration = "";
    selectedDentistId = data.initialDentistId
      ? String(data.initialDentistId)
      : "";
    selectedDate = data.initialDate || "";
    selectedTime = "";
    description = "";
    otherDate =
      selectedDate && !upcomingDayValues.has(selectedDate) ? selectedDate : "";
    clientTreatmentError = "";
    clientDentistError = "";
    clientDayError = "";
    clientTimeError = "";
    clientDurationError = "";
  }

  onMount(() => {
    isMounted = true;
    return () => slotLoader.stop();
  });

  // Navigating to this route again (the top nav "Pedir turno") reuses the
  // component, so the pending answer and the previous choices are dropped.
  // It also runs after mounting from a link.
  afterNavigate(({ type }) => {
    if (type === "enter") return;
    keeping.leave();
    sentFromThisForm = false;
    if (data.isPatient) clearChoices();
  });

  /** @param {string} minutes */
  function chooseDuration(minutes) {
    selectedDuration = minutes;
    clientDurationError = "";
  }

  /** @param {string} start */
  function pickTime(start) {
    selectedTime = start;
    droppedTime = "";
    clientTimeError = "";
  }

  /**
   * @param {string} nextDate
   */
  function handleDateChange(nextDate) {
    selectedDate = nextDate;
    otherDate = nextDate && !upcomingDayValues.has(nextDate) ? nextDate : "";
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

  /** @param {string} selector */
  function focusChoice(selector) {
    void tick().then(() => {
      const el = /** @type {HTMLElement | null} */ (
        document.querySelector(selector) ||
          document.getElementById("other-date")
      );
      el?.focus();
    });
    return false;
  }

  function validatePatientForm() {
    clientTreatmentError = treatment ? "" : "Elegí qué necesitás.";
    clientDurationError = treatment && !duration ? "Elegí la duración." : "";
    clientDentistError = selectedDentistId
      ? ""
      : "Elegí con quién querés atenderte.";
    clientDayError = validateBookingDate(selectedDate, clinicNow);
    clientTimeError =
      selectedTime && slotState.slots.includes(selectedTime)
        ? ""
        : "Elegí un horario libre.";

    if (clientTreatmentError) {
      return focusChoice('input[name="treatmentId"]');
    }
    if (clientDurationError) {
      return focusChoice('input[name="durationChoice"]');
    }
    if (clientDentistError) return focusChoice('input[name="dentistId"]');
    if (clientDayError) return focusChoice('input[name="dayChoice"]');
    if (clientTimeError) return focusChoice('input[name="timeChoice"]');
    return true;
  }

  let submittedSlot = { url: "", time: "" };
  const keeping = createKeepingEnhance({
    refreshBeforeReceipt: data.isPatient ? refreshAll : undefined,
    onStart: () => {
      submittedSlot = { url: slotsUrl, time: selectedTime };
      isSubmitting = true;
      lost = false;
      stale = true;
      if (data.isPatient) {
        sentFromThisForm = true;
        unseenBooking.set({ userId: data.user?.id, waiting: true });
      }
    },
    onAnswer: async (result) => {
      const payload = result.data;
      stale = false;
      if (data.isPatient) unseenBooking.set(null);
      if (data.isPatient && payload?.uncertain) bookingUncertain = true;
      if (payload?.conflict) {
        if (
          data.isPatient &&
          slotsUrl === submittedSlot.url &&
          selectedTime === submittedSlot.time
        ) {
          selectedTime = "";
        }
        await slotLoader.reload();
      }
      await tick();
      if (!data.isPatient) {
        errorBanner?.focus();
      } else if (payload?.success === false) {
        formAlertEl?.focus();
      } else {
        // The confirmation replaces the form: start it from the top and
        // announce it. Runs after SvelteKit's own focus reset in update().
        window.scrollTo({ top: 0, behavior: "instant" });
        doneHeadingEl?.focus({ preventScroll: true });
      }
    },
    onDone: async (wasLost) => {
      isSubmitting = false;
      lost = wasLost;
      stale = wasLost;
      if (!wasLost) return;
      if (data.isPatient) unseenBooking.set(null);
      // The booking may exist: reloading or resending could mislead.
      if (data.isPatient) bookingUncertain = true;
      await tick();
      (data.isPatient ? formAlertEl : errorBanner)?.focus();
    },
    onIgnored: (result) => {
      if (!data.isPatient) return;
      const rejected =
        result.data?.success === false && !result.data?.uncertain;
      unseenBooking.set(
        rejected ? null : { userId: data.user?.id, waiting: false },
      );
    },
  });

  /** @type {import('$app/forms').SubmitFunction} */
  function handlePatientSubmit(input) {
    if (
      bookingUncertain ||
      isSubmitting ||
      waitingForEarlier ||
      !validatePatientForm()
    ) {
      input.cancel();
      return;
    }
    return keeping(input);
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
  $: slotsUrl =
    selectedDentistId && selectedDate && !dateProblem && duration
      ? availabilityUrl({
          dentistId: selectedDentistId,
          date: selectedDate,
          treatmentId: selectedTreatmentId,
          durationMinutes: duration,
          patientId: data.isPatient ? "" : selectedPatientId,
        })
      : "";
  $: if (isMounted) slotLoader.sync(slotsUrl);
  $: slots = slotState.slots;
  $: announcement = slotAnnouncement(slotState, duration, droppedTime);
  $: chosenRange =
    selectedTime && duration ? formatTimeRange(selectedTime, duration) : "";

  $: morningSlots = slots.filter((t) => t < "12:00");
  $: afternoonSlots = slots.filter((t) => t >= "12:00");
  $: nextSuggestedDay =
    selectedDate && !dateProblem ? nextClinicWeekdayAfter(selectedDate) : "";

  $: treatmentError =
    clientTreatmentError || fieldErrorFor(fieldErrors, "treatmentId") || "";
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
        confirmedAppointment.treatmentName,
        formatTimeRange(
          confirmedAppointment.time,
          confirmedAppointment.durationMinutes,
        ),
        typeof confirmedAppointment.description === "string"
          ? confirmedAppointment.description.trim()
          : "",
      ]
        .filter(Boolean)
        .join(" · ")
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

        {#if data.treatmentsError}
          <div class="patient-sheet">
            <div class="alert alert-danger" role="alert">
              {data.treatmentsError}
            </div>
            <button
              type="button"
              class="btn btn-outline-primary"
              on:click={() => refreshAll()}
            >
              Reintentar
            </button>
          </div>
        {:else if treatments.length === 0}
          <div class="patient-sheet">
            <h2 class="h4 fw-bold">Todavía no hay turnos para pedir</h2>
            <p>
              La clínica no tiene prestaciones con reserva online. Comunicate
              con la clínica para pedir tu turno.
            </p>
            <p class="patient-help mb-4">
              Las prestaciones que requieren indicación las reserva el
              odontólogo. Los turnos ya reservados siguen vigentes.
            </p>
            <div class="patient-actions">
              <a href="/appointments" class="btn btn-outline-primary">
                Ver mis turnos
              </a>
            </div>
          </div>
        {/if}

        {#if fromCover && selectedDate && !dateProblem && treatments.length > 0}
          <div class="patient-sheet patient-from-cover" role="status">
            <strong>Guardamos tu día:</strong>
            {formatClinicDateLong(selectedDate)}. Ahora elegí qué necesitás, con
            quién y a qué hora.
          </div>
        {/if}

        {#if !data.treatmentsError && treatments.length > 0}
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
            {#if duration}
              <input type="hidden" name="durationMinutes" value={duration} />
            {/if}

            <div class="patient-sheet patient-steps">
              <div>
                <fieldset
                  class="patient-fieldset"
                  aria-describedby={treatmentError
                    ? "e-treatment treatment-note"
                    : "treatment-note"}
                >
                  <legend class="patient-legend">Qué necesitás</legend>
                  {#each specialties as specialty (specialty.id)}
                    <h2 class="patient-slot-title">{specialty.name}</h2>
                    <div class="patient-people mb-3">
                      {#each specialty.items as item (item.id)}
                        <label class="patient-choice">
                          <input
                            type="radio"
                            name="treatmentId"
                            value={String(item.id)}
                            checked={selectedTreatmentId === String(item.id)}
                            on:change={() => chooseTreatment(String(item.id))}
                          />
                          <strong>{item.name}</strong>
                          <small>{formatDurations(item.durations)}</small>
                        </label>
                      {/each}
                    </div>
                  {/each}
                </fieldset>
                {#if treatment && treatment.durations.length > 1}
                  <DurationChoice
                    options={treatment.durations}
                    value={duration}
                    onchoose={chooseDuration}
                    error={clientDurationError}
                  />
                {/if}
                <p class="patient-help" id="treatment-note">
                  Las prestaciones que requieren indicación las reserva el
                  odontólogo.
                </p>
                {#if treatmentError}
                  <p id="e-treatment" class="patient-field-error">
                    <i class="bi bi-exclamation-circle" aria-hidden="true"></i>
                    {treatmentError}
                  </p>
                {/if}
              </div>

              <fieldset
                class="patient-fieldset"
                aria-describedby={dentistError ? "e-dentist" : undefined}
              >
                <legend class="patient-legend">Con quién</legend>
                {#if !treatment}
                  <p class="patient-blank mb-0">
                    Elegí primero qué necesitás para ver quién lo atiende.
                  </p>
                {/if}
                <div class="patient-people">
                  {#each dentistOptions as dentist (dentist.id)}
                    {@const specs = formatDentistSpecialties(dentist)}
                    <label class="patient-choice">
                      <input
                        type="radio"
                        name="dentistId"
                        value={String(dentist.id)}
                        checked={selectedDentistId === String(dentist.id)}
                        on:change={() => {
                          selectedDentistId = String(dentist.id);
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
                <p
                  class="patient-help mb-3"
                  class:visually-hidden={slotState.ready && slots.length === 0}
                  role="status"
                >
                  {announcement}
                </p>
                {#if !slotsUrl}
                  <p class="patient-blank mb-0">
                    Elegí qué necesitás, con quién y qué día para ver los
                    horarios libres.
                  </p>
                {:else if slotState.loading}
                  <div class="patient-skeleton" aria-hidden="true"></div>
                {:else if slotState.error}
                  <div class="alert alert-danger mb-0" role="alert">
                    <p class="mb-2">{slotState.error}</p>
                    <button
                      type="button"
                      class="btn btn-outline-primary"
                      on:click={() => slotLoader.reload()}
                    >
                      Reintentar
                    </button>
                  </div>
                {:else if slotState.ready && slots.length === 0}
                  <div class="patient-blank">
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
                {:else if duration}
                  <p class="patient-help mb-3">
                    Solo ves horarios libres, sin cruces con tus otros turnos.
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
                            on:change={() => pickTime(slot)}
                          />
                          {formatTimeRange(slot, duration)}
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
                            on:change={() => pickTime(slot)}
                          />
                          {formatTimeRange(slot, duration)}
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
                      Para no reservar dos veces, revisá tu lista antes de
                      volver a pedirlo.
                    </p>
                    <a href="/appointments" class="btn btn-primary">
                      Revisar Mis turnos
                    </a>
                  </div>
                {:else if waitingForEarlier}
                  <div class="alert alert-info mb-0" role="status">
                    Todavía estamos esperando la respuesta del turno que
                    enviaste.
                  </div>
                {:else if feedback?.conflict}
                  <div class="alert alert-warning mb-0" role="alert">
                    <strong>{feedback.error}</strong>
                    <p class="mb-0">
                      {#if slotState.loading}
                        Estamos actualizando la lista de horarios libres.
                      {:else if slotState.error}
                        No pudimos actualizar la lista de horarios libres.
                      {:else}
                        La lista de horarios libres ya está actualizada.
                      {/if}
                    </p>
                  </div>
                {:else if feedback?.error}
                  <div class="alert alert-danger mb-0" role="alert">
                    {feedback.error}
                  </div>
                {:else if fieldErrors}
                  <div class="alert alert-danger mb-0" role="alert">
                    Revisá los datos marcados.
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
                <p class="mb-2">
                  {treatment
                    ? `${treatment.name}${duration ? ` · ${duration} min` : ""}`
                    : "Falta elegir qué necesitás"}
                </p>
                {#if chosenRange}
                  <p class="patient-summary-big mb-2">{chosenRange}</p>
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
                disabled={isSubmitting || bookingUncertain || waitingForEarlier}
              >
                {isSubmitting && sentFromThisForm
                  ? "Confirmando…"
                  : "Confirmar turno"}
              </button>
            </aside>
          </form>
        {/if}
      </div>
    </div>
  {/if}
{:else}
  <FormCard
    title="Programar turno"
    subtitle="Programar un nuevo turno"
    error={lost ? UNCONFIRMED_MESSAGE : feedback?.error}
    fieldErrors={lost ? undefined : fieldErrors}
    bind:errorBannerEl={errorBanner}
    backHref="/appointments"
    backLabel={isDentistRole
      ? "Volver a la agenda"
      : "Volver a la lista de turnos"}
  >
    {#if data.treatmentsError}
      <div class="alert alert-danger" role="alert">{data.treatmentsError}</div>
      <button
        type="button"
        class="btn btn-outline-primary"
        on:click={() => refreshAll()}
      >
        Reintentar
      </button>
    {:else if treatments.length === 0}
      {#if isDentistRole}
        <p>
          No tenés prestaciones habilitadas para reservar. Pedile a
          administración que las cargue y te habilite.
        </p>
      {:else}
        <p>
          Todavía no hay prestaciones para reservar. Creá una con reserva
          directa y habilitá al menos un odontólogo. Las que requieren
          indicación las reserva el odontólogo.
        </p>
      {/if}
      <p class="auth-help-text">Los turnos ya reservados siguen vigentes.</p>
      {#if !isDentistRole}
        <a href="/treatments" class="btn auth-btn-primary">Ir a Prestaciones</a>
      {/if}
    {:else}
      <form method="POST" class="auth-form" use:enhance={keeping}>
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

        <div class="mb-3">
          <label for="treatmentId" class="form-label"
            >Prestación <span aria-hidden="true">*</span></label
          >
          <select
            class="form-select auth-input"
            class:is-invalid={Boolean(treatmentError)}
            id="treatmentId"
            name="treatmentId"
            value={selectedTreatmentId}
            on:change={(event) => chooseTreatment(event.currentTarget.value)}
            aria-invalid={treatmentError ? "true" : undefined}
            aria-describedby={treatmentError
              ? "treatmentId-error treatmentId-help"
              : "treatmentId-help"}
            required
          >
            <option value="" disabled>Elegí una prestación</option>
            {#each specialties as specialty (specialty.id)}
              <optgroup label={specialty.name}>
                {#each specialty.items as item (item.id)}
                  <option value={String(item.id)}>
                    {item.name} ({formatDurations(item.durations)})
                  </option>
                {/each}
              </optgroup>
            {/each}
          </select>
          {#if treatmentError}
            <p id="treatmentId-error" class="field-error">{treatmentError}</p>
          {/if}
          <div id="treatmentId-help" class="auth-help-text">
            {#if treatment && treatment.durations.length === 1}
              Dura {treatment.durations[0]} min.
            {/if}
            {#if !isDentistRole}
              Las prestaciones que requieren indicación las reserva el
              odontólogo.
            {/if}
          </div>
        </div>
        {#if treatment && treatment.durations.length > 1}
          <DurationChoice
            options={treatment.durations}
            value={duration}
            onchoose={(minutes) => (selectedDuration = minutes)}
            required
          />
        {/if}
        {#if duration}
          <input type="hidden" name="durationMinutes" value={duration} />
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
              class:is-invalid={Boolean(
                fieldErrorFor(fieldErrors, "dentistId"),
              )}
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
              <option value="" disabled
                >{treatment
                  ? "Elegí un odontólogo"
                  : "Elegí primero la prestación"}</option
              >
              {#each dentistOptions as dentist (dentist.id)}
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
              max={latestStart(duration ?? 30)}
              step="900"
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

        <StaffSlots
          {slotState}
          {duration}
          selected={selectedTime}
          message={slotsUrl
            ? announcement
            : dateProblem ||
              "Elegí prestación, odontólogo y día para ver los horarios libres."}
          onpick={(start) => {
            selectedTime = start;
            droppedTime = "";
          }}
          onretry={() => slotLoader.reload()}
        />

        <!-- Descripción -->
        <div class="mb-3">
          <label for="description" class="form-label"
            >Descripción / Motivo</label
          >
          {#if data.demo?.demoMode}
            <AppointmentReasonSelect
              class="form-select auth-input"
              reasons={data.demo.appointmentReasons}
              bind:value={description}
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
              bind:value={description}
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
    {/if}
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
