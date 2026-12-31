<script>
  import { onMount, tick } from "svelte";
  import { enhance } from "$app/forms";
  import { refreshAll } from "$app/navigation";
  import { restoreLegacyReason } from "./legacyReason.js";
  import AppointmentReasonSelect from "#lib/components/AppointmentReasonSelect.svelte";
  import DurationChoice from "#lib/components/DurationChoice.svelte";
  import FormCard from "#lib/components/FormCard.svelte";
  import StaffSlots from "#lib/components/StaffSlots.svelte";
  import {
    appointmentRange,
    appointmentTreatment,
    availabilityUrl,
    DEFAULT_DURATION_MINUTES,
    durationFor,
    formatTimeRange,
    groupBySpecialty,
    latestStart,
    slotAnnouncement,
  } from "#lib/utils/booking.js";
  import {
    APPOINTMENT_HOURS_HELP,
    fieldErrorFor,
    formatLocalDate,
    getStatusClass,
    getStatusLabel,
  } from "#lib/utils/formatters.js";
  import { isTerminalAppointmentStatus } from "#lib/utils/dentistSchedule.js";
  import { createKeepingEnhance } from "#lib/utils/keepingEnhance.js";
  import { validateBookingDate } from "#lib/utils/landingBooking.js";
  import { createSlotLoader, noSlots } from "#lib/utils/slotLoader.js";
  import { validTransitions } from "#lib/utils/statusMachine.js";
  import { formatDurations } from "#lib/utils/treatments.js";

  /** @type {import('./$types').PageData} */
  export let data;
  /** @type {import('./$types').ActionData} */
  export let form;

  const UNCONFIRMED_MESSAGE =
    "No pudimos confirmar si los cambios del turno se guardaron. Revisá la lista de turnos antes de volver a intentarlo.";

  let isSubmitting = false;
  let isMounted = false;
  let lost = false;
  // From sending until the answer: earlier messages no longer apply.
  let stale = false;
  /** @type {HTMLElement | null} */
  let errorBanner = null;

  $: feedback = stale ? null : form;
  $: fieldErrors = feedback?.fieldErrors;
  $: isDentistRole = data.user?.role === "DENTIST";

  const initialPatientId = data.appointment?.patientId;
  let selectedPatientId = initialPatientId ? String(initialPatientId) : "";
  const initialDentistId = data.appointment?.dentistId;
  let selectedDentistId = initialDentistId ? String(initialDentistId) : "";
  let selectedDate = data.appointment?.date ?? "";
  let selectedTime = data.appointment?.time ?? "";
  let description = data.appointment?.description || "";
  /** Empty while the stored treatment is kept. */
  let selectedTreatmentId = "";
  let selectedDuration = "";
  let durationError = "";
  /** @type {string} */
  let selectedStatus = data.appointment?.status || "";

  $: storedId = data.appointment?.treatmentId ?? null;
  $: storedDuration =
    data.appointment?.durationMinutes ?? DEFAULT_DURATION_MINUTES;
  $: storedLabel = `${appointmentTreatment(data.appointment ?? {})} (${storedDuration} min)`;
  // Once stored, a choice is the current treatment and leaves the other options.
  $: if (selectedTreatmentId && Number(selectedTreatmentId) === storedId) {
    selectedTreatmentId = "";
    selectedDuration = "";
  }
  /** @type {any[]} */
  $: treatments = data.treatments ?? [];
  $: otherSpecialties = groupBySpecialty(
    treatments.filter((t) => t.id !== storedId),
  );
  $: storedBookable = treatments.find((t) => t.id === storedId);
  $: chosen = selectedTreatmentId
    ? treatments.find((t) => String(t.id) === selectedTreatmentId)
    : storedBookable;
  $: duration = selectedTreatmentId
    ? durationFor(chosen, selectedDuration)
    : Number(selectedDuration) || storedDuration;
  // Only the dentist decides how long a treatment with several durations takes.
  $: durationOptions = selectedTreatmentId
    ? (chosen?.durations ?? [])
    : isDentistRole && storedBookable
      ? [...new Set([storedDuration, ...storedBookable.durations])].sort(
          (a, b) => a - b,
        )
      : [];
  $: newChoice = Boolean(selectedTreatmentId) || duration !== storedDuration;
  $: durationOnly = !selectedTreatmentId && newChoice;
  $: needsTreatment = !storedId && !selectedTreatmentId;

  // P-6c (design.md §7): «selector de estado con transiciones válidas».
  // The current status is always offered (backend no-op, see statusMachine);
  // terminal states show read-only text and no selector.
  $: currentStatus = data.appointment?.status || "";
  $: statusOptions = validTransitions(currentStatus);
  // The backend also enforces both: finished appointments are read-only, and
  // one in progress keeps its reservation.
  $: isFinished = isTerminalAppointmentStatus(currentStatus);
  $: isInProgress = currentStatus === "IN_PROGRESS";

  /**
   * Who may take the appointment with a treatment: its enabled dentists, plus
   * the current one while the stored treatment is kept.
   *
   * @param {string} treatmentId
   * @returns {any[]}
   */
  function dentistsFor(treatmentId) {
    let ids = null;
    if (treatmentId) {
      const next = treatments.find((t) => String(t.id) === treatmentId);
      ids = next?.dentists.map((/** @type {any} */ d) => d.id) ?? [];
    } else if (storedId) {
      ids = [data.appointment.dentistId, ...(data.storedDentistIds ?? [])];
    }
    if (!ids || isDentistRole || isInProgress) return data.dentists;
    return data.dentists.filter((/** @type {any} */ d) => ids.includes(d.id));
  }
  // Svelte only sees what the statement names, not what the function reads.
  $: listInputs = [data, treatments, storedId, isDentistRole, isInProgress];
  $: dentistOptions = listInputs && dentistsFor(selectedTreatmentId);

  /** Keeps every later choice that stays valid. @param {string} id */
  function chooseTreatment(id) {
    selectedTreatmentId = id;
    selectedDuration = "";
    durationError = "";
    if (
      !dentistsFor(id).some((d) => String(d.id) === String(selectedDentistId))
    ) {
      selectedDentistId = "";
    }
  }

  // Mirrors the backend: a stored schedule outside business hours or off the
  // quarter-hour grid stays valid only while date, time, participants and
  // treatment are kept. Any change is a new reservation.
  $: keepsReservation =
    !newChoice &&
    selectedDate === data.appointment?.date &&
    selectedTime === data.appointment?.time &&
    selectedPatientId === String(data.appointment?.patientId) &&
    selectedDentistId === String(data.appointment?.dentistId);

  $: selectedPatient = data.patients.find(function (/** @type {any} */ p) {
    return p.id === parseInt(selectedPatientId);
  });
  $: storedDentist = data.dentists.find(
    (/** @type {any} */ d) => d.id === data.appointment?.dentistId,
  );
  $: storedPatient = data.patients.find(
    (/** @type {any} */ p) => p.id === data.appointment?.patientId,
  );

  let slotState = noSlots();
  let droppedTime = "";
  const slotLoader = createSlotLoader((next) => {
    slotState = next;
    droppedTime = "";
    if (
      next.ready &&
      !keepsReservation &&
      selectedTime &&
      !next.slots.includes(selectedTime) &&
      !validateBookingDate(selectedDate, new Date())
    ) {
      droppedTime = selectedTime;
      selectedTime = "";
    }
  });
  // An appointment without a treatment has no times until one is chosen.
  $: slotsUrl =
    !isFinished &&
    !isInProgress &&
    !needsTreatment &&
    duration &&
    selectedDentistId &&
    selectedDate
      ? availabilityUrl({
          dentistId: selectedDentistId,
          date: selectedDate,
          appointmentId: data.appointment.id,
          ...(newChoice
            ? {
                treatmentId: selectedTreatmentId || storedId,
                durationMinutes: duration,
              }
            : {}),
          patientId: selectedPatientId,
        })
      : "";
  $: if (isMounted) slotLoader.sync(slotsUrl);

  onMount(() => {
    isMounted = true;
    return () => slotLoader.stop();
  });

  const keeping = createKeepingEnhance({
    onStart: () => {
      isSubmitting = true;
      lost = false;
      stale = true;
    },
    onAnswer: async (result) => {
      stale = false;
      // The backend answered, so reloading the row cannot drop the form.
      if (result.data?.conflict || result.data?.reload) {
        await refreshAll();
        await slotLoader.reload();
      }
      await tick();
      errorBanner?.focus();
    },
    onDone: async (wasLost) => {
      isSubmitting = false;
      lost = wasLost;
      stale = wasLost;
      if (!wasLost) return;
      await tick();
      errorBanner?.focus();
    },
  });

  /** @type {import('$app/forms').SubmitFunction} */
  function handleSubmit(input) {
    if (selectedTreatmentId && !duration) {
      input.cancel();
      durationError = "Elegí la duración.";
      void tick().then(() =>
        /** @type {HTMLElement | null} */ (
          document.querySelector('input[name="durationChoice"]')
        )?.focus(),
      );
      return;
    }
    return keeping(input);
  }

  // A page rendered with a rejected answer brings the sent values back.
  /** @type {any} */
  let lastAppliedOldData = null;
  $: if (form?.oldData && form.oldData !== lastAppliedOldData) {
    lastAppliedOldData = form.oldData;
    if (form.oldData.patientId !== undefined) {
      selectedPatientId = String(form.oldData.patientId);
    }
    if (form.oldData.dentistId !== undefined) {
      selectedDentistId = String(form.oldData.dentistId);
    }
    if (form.oldData.appointmentDate !== undefined) {
      selectedDate = String(form.oldData.appointmentDate);
    }
    if (form.oldData.appointmentTime !== undefined) {
      selectedTime = String(form.oldData.appointmentTime);
    }
    if (form.oldData.description !== undefined) {
      description = restoreLegacyReason(
        String(form.oldData.description),
        data.appointment?.description,
      );
    }
    if (form.oldData.treatmentId !== undefined) {
      selectedTreatmentId = String(
        Number(form.oldData.treatmentId) === storedId
          ? ""
          : form.oldData.treatmentId,
      );
    }
    if (form.oldData.durationMinutes !== undefined) {
      // eslint-disable-next-line no-useless-assignment -- read by the reactive statements above
      selectedDuration = String(form.oldData.durationMinutes);
    }
    if (form.oldData.status !== undefined && form.oldData.status !== "") {
      selectedStatus = String(form.oldData.status);
    }
  }

  // Another session may start the appointment while this one tries to move it.
  // These fields are then locked, so the rejected values must not stay in them.
  $: if (isInProgress) {
    // Reading this makes the block run after the re-sync above.
    void lastAppliedOldData;
    selectedPatientId = String(data.appointment.patientId);
    selectedDentistId = String(data.appointment.dentistId);
    selectedDate = data.appointment.date;
    selectedTime = data.appointment.time;
    selectedTreatmentId = "";
    // eslint-disable-next-line no-useless-assignment -- read by the reactive statements above
    selectedDuration = "";
    if (!statusOptions.includes(/** @type {any} */ (selectedStatus))) {
      selectedStatus = currentStatus;
    }
  }
</script>

<svelte:head>
  <title>Editar Turno | Dental Clinic</title>
</svelte:head>

<FormCard
  title="Editar Turno"
  subtitle={isFinished
    ? "Este turno ya no se puede modificar"
    : "Modificá los detalles del turno"}
  error={lost ? UNCONFIRMED_MESSAGE : feedback?.error}
  fieldErrors={lost ? undefined : fieldErrors}
  bind:errorBannerEl={errorBanner}
  backHref="/appointments"
  backLabel="Volver a la lista de turnos"
>
  {#if isFinished}
    <div class="auth-info-summary">
      <div class="row g-2">
        <div class="col-12">
          <span class="auth-info-label">Estado</span>
          <div>
            <span class="badge {getStatusClass(currentStatus)}"
              >{getStatusLabel(currentStatus)}</span
            >
          </div>
        </div>
        <div class="col-sm-6">
          <span class="auth-info-label">Paciente</span>
          <div>
            {storedPatient
              ? `${storedPatient.firstName} ${storedPatient.lastName}`
              : "Sin datos"}
          </div>
        </div>
        <div class="col-sm-6">
          <span class="auth-info-label">Odontólogo</span>
          <div>
            {storedDentist
              ? `Dr/a. ${storedDentist.firstName} ${storedDentist.lastName}`
              : "Sin datos"}
          </div>
        </div>
        <div class="col-12">
          <span class="auth-info-label">Prestación</span>
          <div>{storedLabel}</div>
        </div>
        <div class="col-sm-6">
          <span class="auth-info-label">Fecha</span>
          <div>{formatLocalDate(data.appointment.date)}</div>
        </div>
        <div class="col-sm-6">
          <span class="auth-info-label">Hora</span>
          <div>{formatTimeRange(data.appointment.time, storedDuration)}</div>
        </div>
        <div class="col-12">
          <span class="auth-info-label">Motivo</span>
          <div>{data.appointment.description || "Sin motivo"}</div>
        </div>
      </div>
    </div>
  {:else}
    <form method="POST" class="auth-form" use:enhance={handleSubmit}>
      {#if isInProgress}
        <p id="in-progress-note" class="auth-help-text">
          El turno está en curso: podés cambiar el motivo o el estado, pero no
          la reserva.
        </p>
        <input type="hidden" name="patientId" value={selectedPatientId} />
      {/if}
      <p class="auth-help-text">
        Reservado: {formatLocalDate(data.appointment.date)}, {appointmentRange(
          data.appointment,
        )}
      </p>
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
          name={isInProgress ? undefined : "patientId"}
          bind:value={selectedPatientId}
          disabled={isInProgress}
          aria-invalid={fieldErrorFor(fieldErrors, "patientId")
            ? "true"
            : undefined}
          aria-describedby={fieldErrorFor(fieldErrors, "patientId")
            ? "patientId-error"
            : undefined}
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

      {#if data.treatmentsError}
        <div class="alert alert-danger" role="alert">
          <span>{data.treatmentsError}</span>
          <button
            type="button"
            class="btn btn-outline-primary ms-2"
            on:click={() => refreshAll()}
          >
            Reintentar
          </button>
        </div>
      {/if}

      {#if isInProgress}
        <dl class="admin-fixed-field">
          <dt>Prestación</dt>
          <dd>{storedLabel}</dd>
        </dl>
      {:else}
        <div class="mb-3">
          <label for="treatmentId" class="form-label">Prestación</label>
          <select
            class="form-select auth-input"
            id="treatmentId"
            name={durationOnly ? undefined : "treatmentId"}
            value={selectedTreatmentId}
            on:change={(event) => chooseTreatment(event.currentTarget.value)}
            aria-describedby={needsTreatment ? "treatmentId-help" : undefined}
          >
            <option value=""
              >{storedId ? `${storedLabel}, la actual` : storedLabel}</option
            >
            {#each otherSpecialties as specialty (specialty.id)}
              <optgroup label={specialty.name}>
                {#each specialty.items as item (item.id)}
                  <option value={String(item.id)}>
                    {item.name} ({formatDurations(item.durations)})
                  </option>
                {/each}
              </optgroup>
            {/each}
          </select>
          {#if needsTreatment}
            <div id="treatmentId-help" class="auth-help-text">
              Para cambiar horario, odontólogo o paciente, elegí una prestación.
              El motivo se puede editar igual.
              {#if !data.treatmentsError && treatments.length === 0}
                {#if isDentistRole}
                  No tenés prestaciones habilitadas: pedile a administración que
                  las cargue.
                {:else}
                  No hay ninguna para reservar: creala en
                  <a href="/treatments">Prestaciones</a>.
                {/if}
              {/if}
            </div>
          {/if}
        </div>
        {#if durationOptions.length > 1}
          <DurationChoice
            options={durationOptions}
            value={duration}
            onchoose={(minutes) => {
              selectedDuration = minutes;
              durationError = "";
            }}
            error={durationError}
          />
        {/if}
        {#if durationOnly}
          <input type="hidden" name="treatmentId" value={storedId} />
        {/if}
        {#if newChoice && duration}
          <input type="hidden" name="durationMinutes" value={duration} />
        {/if}
      {/if}

      <!-- Seleccionar Odontólogo -->
      <div class="row">
        <div class="col-md-12 mb-3">
          <label for="dentistId" class="form-label"
            >Odontólogo <span aria-hidden="true">*</span></label
          >
          {#if isDentistRole || isInProgress}
            <input type="hidden" name="dentistId" value={selectedDentistId} />
          {/if}
          <select
            class="form-select auth-input"
            class:is-invalid={Boolean(fieldErrorFor(fieldErrors, "dentistId"))}
            id="dentistId"
            name={isDentistRole || isInProgress ? undefined : "dentistId"}
            bind:value={selectedDentistId}
            disabled={isDentistRole || isInProgress}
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
            {#each dentistOptions as dentist (dentist.id)}
              <option value={String(dentist.id)}>
                Dr/a. {dentist.firstName}
                {dentist.lastName} (Mat. {dentist.registrationNumber})
              </option>
            {/each}
          </select>
          {#if isDentistRole}
            <div id="dentistId-role-note" class="auth-help-text">
              No podés reasignar el odontólogo del turno.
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
            bind:value={selectedDate}
            readonly={isInProgress}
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
            min={keepsReservation ? undefined : "08:00"}
            max={keepsReservation
              ? undefined
              : latestStart(duration ?? storedDuration)}
            step={keepsReservation ? undefined : 900}
            bind:value={selectedTime}
            readonly={isInProgress}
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

      {#if !isInProgress && !needsTreatment}
        <StaffSlots
          {slotState}
          {duration}
          selected={selectedTime}
          message={slotsUrl
            ? slotAnnouncement(slotState, duration, droppedTime)
            : "Elegí prestación, odontólogo y día para ver los horarios libres."}
          onpick={(start) => {
            selectedTime = start;
            droppedTime = "";
          }}
          onretry={() => slotLoader.reload()}
        />
      {/if}

      <!-- Descripción -->
      <div class="mb-3">
        <label for="description" class="form-label">Descripción / Motivo</label>
        {#if data.demo?.demoMode}
          <AppointmentReasonSelect
            class="form-select auth-input"
            reasons={data.demo.appointmentReasons}
            bind:value={description}
            current={data.appointment?.description || ""}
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

      <!-- Estado del turno (solo transiciones válidas; design.md §6.3/§7).
         El PUT /api/appointments/{id} no acepta estado (AppointmentRequestDTO
         no lo tiene), así que +page.server.js envía un PATCH separado a
         /appointments/{id}/status cuando el estado cambia.
         FormCard muestra form?.error (transición inválida o fallo de PATCH) en el
         banner superior; #status-error muestra fieldErrors.status inline si aplica. -->
      <div class="mb-3">
        <label for="statusSelect" class="form-label">Estado del turno</label>
        {#if currentStatus && statusOptions.length > 0}
          <select
            class="form-select auth-input"
            class:is-invalid={Boolean(fieldErrorFor(fieldErrors, "status"))}
            id="statusSelect"
            name="status"
            bind:value={selectedStatus}
            aria-invalid={fieldErrorFor(fieldErrors, "status")
              ? "true"
              : undefined}
            aria-describedby={fieldErrorFor(fieldErrors, "status")
              ? "status-error"
              : undefined}
          >
            <option value={currentStatus}
              >{getStatusLabel(currentStatus)} (actual)</option
            >
            {#each statusOptions as option (option)}
              <option value={option}>{getStatusLabel(option)}</option>
            {/each}
          </select>
          {#if fieldErrorFor(fieldErrors, "status")}
            <p id="status-error" class="field-error">
              {fieldErrorFor(fieldErrors, "status")}
            </p>
          {/if}
        {/if}
      </div>

      <div class="auth-actions">
        <a href="/appointments" class="btn btn-outline-primary">Cancelar</a>
        <button
          type="submit"
          class="btn auth-btn-primary"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Guardando..." : "Actualizar Turno"}
        </button>
      </div>
    </form>
  {/if}
</FormCard>
