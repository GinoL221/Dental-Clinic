<script>
  import { enhance } from "$app/forms";
  import { restoreLegacyReason } from "./legacyReason.js";
  import AppointmentReasonSelect from "#lib/components/AppointmentReasonSelect.svelte";
  import FormCard from "#lib/components/FormCard.svelte";
  import {
    APPOINTMENT_HOURS_HELP,
    fieldErrorFor,
    formatLocalDate,
    getStatusClass,
    getStatusLabel,
  } from "#lib/utils/formatters.js";
  import { isTerminalAppointmentStatus } from "#lib/utils/dentistSchedule.js";
  import { validTransitions } from "#lib/utils/statusMachine.js";

  /** @type {import('./$types').PageData} */
  export let data;
  /** @type {import('./$types').ActionData} */
  export let form;

  let isSubmitting = false;
  /** @type {import("$app/forms").SubmitFunction} */
  function handleEnhance() {
    isSubmitting = true;
    return async ({ update }) => {
      try {
        // Failed edits return plain action data. A native reset would clear
        // the selected reason on client-side navigation. Still reload the row.
        await update({ reset: false });
      } finally {
        isSubmitting = false;
      }
    };
  }

  $: appointment = (form && form.oldData) || data.appointment;
  $: fieldErrors = form?.fieldErrors;
  $: isDentistRole = data.user?.role === "DENTIST";

  const initialPatientId = data.appointment?.patientId;
  let selectedPatientId = initialPatientId ? String(initialPatientId) : "";
  const initialDentistId = data.appointment?.dentistId;
  let selectedDentistId = initialDentistId ? String(initialDentistId) : "";
  let selectedDate =
    form?.oldData?.appointmentDate ?? data.appointment?.date ?? "";
  let selectedTime =
    form?.oldData?.appointmentTime ?? data.appointment?.time ?? "";

  // Mirrors the backend: a stored schedule outside business hours or off the
  // half-hour grid stays valid only while date, time and participants are
  // kept. Any change is a new reservation, so the current rules apply.
  $: keepsReservation =
    selectedDate === data.appointment?.date &&
    selectedTime === data.appointment?.time &&
    selectedPatientId === String(data.appointment?.patientId) &&
    selectedDentistId === String(data.appointment?.dentistId);

  $: selectedPatient = data.patients.find(function (/** @type {any} */ p) {
    return p.id === parseInt(selectedPatientId);
  });

  // P-6c (design.md §7): «selector de estado con transiciones válidas».
  // The current status is always offered (backend no-op, see statusMachine);
  // terminal states show read-only text and no selector.
  $: currentStatus = data.appointment?.status || "";
  $: statusOptions = validTransitions(currentStatus);
  // The backend also enforces both: finished appointments are read-only, and
  // one in progress keeps its reservation.
  $: isFinished = isTerminalAppointmentStatus(currentStatus);
  $: isInProgress = currentStatus === "IN_PROGRESS";
  $: storedDentist = data.dentists.find(
    (/** @type {any} */ d) => d.id === data.appointment?.dentistId,
  );
  $: storedPatient = data.patients.find(
    (/** @type {any} */ p) => p.id === data.appointment?.patientId,
  );
  /** @type {string} */
  let selectedStatus = data.appointment?.status || "";

  // Re-sync bound select values whenever a failed submit returns form.oldData
  // (covers both JS-enhanced updates and no-JS SSR re-renders) without
  // overwriting active user edits before the next submission.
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
  error={form?.error}
  fieldErrors={form?.fieldErrors}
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
        <div class="col-sm-6">
          <span class="auth-info-label">Fecha</span>
          <div>{formatLocalDate(data.appointment.date)}</div>
        </div>
        <div class="col-sm-6">
          <span class="auth-info-label">Hora</span>
          <div>{data.appointment.time}</div>
        </div>
        <div class="col-12">
          <span class="auth-info-label">Motivo</span>
          <div>{data.appointment.description || "Sin motivo"}</div>
        </div>
      </div>
    </div>
  {:else}
    <form method="POST" class="auth-form" use:enhance={handleEnhance}>
      {#if isInProgress}
        <p id="in-progress-note" class="auth-help-text">
          El turno está en curso: podés cambiar el motivo o el estado, pero no
          la reserva.
        </p>
        <input type="hidden" name="patientId" value={selectedPatientId} />
      {/if}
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
            {#each data.dentists as dentist (dentist.id)}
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
            max={keepsReservation ? undefined : "17:30"}
            step={keepsReservation ? undefined : 1800}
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

      <!-- Descripción -->
      <div class="mb-3">
        <label for="description" class="form-label">Descripción / Motivo</label>
        {#if data.demo?.demoMode}
          <AppointmentReasonSelect
            class="form-select auth-input"
            reasons={data.demo.appointmentReasons}
            value={restoreLegacyReason(
              appointment.description || "",
              data.appointment?.description,
            )}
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
            value={appointment.description || ""}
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
