<script>
  import { enhance } from "$app/forms";
  import { tick } from "svelte";
  import ListPageHeader from "#lib/components/ListPageHeader.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import ConfirmDialog from "#lib/components/ConfirmDialog.svelte";
  import AppointmentSlot from "#lib/components/AppointmentSlot.svelte";
  import DentistCancelDialog from "#lib/components/DentistCancelDialog.svelte";
  import PatientCancelDialog from "#lib/components/PatientCancelDialog.svelte";
  import {
    appointmentRange,
    appointmentTreatment,
  } from "#lib/utils/booking.js";
  import {
    findActiveConflictForUpcoming,
    sortAdminAppointments,
  } from "#lib/utils/adminDashboard.js";
  import {
    compareAppointmentsAsc,
    compareAppointmentsDesc,
    canPatientCancelAppointment,
    formatClinicDateFull,
    formatClinicDateLong,
    formatDentistDisplayName,
    getClinicDateDisplayParts,
    getClinicTodayIso,
    isUpcomingPatientAppointment,
  } from "#lib/utils/clinicClock.js";
  import {
    findInProgressAppointment,
    getDentistQuickActions,
    getDentistStatusChipMeta,
    getDentistStatusSuccessMessage,
    isTerminalAppointmentStatus,
    sortDentistAgenda,
  } from "#lib/utils/dentistSchedule.js";
  import {
    formatLocalDate,
    getStatusClass,
    getStatusLabel,
    resolvePatientName,
  } from "#lib/utils/formatters.js";

  /** @type {import('./$types').PageData} */
  export let data;
  /** @type {import('./$types').ActionData} */
  export let form;

  let searchQuery = "";
  let statusFilter = "ALL";
  let dentistFilter = "";
  let cancelBusy = false;
  let adminStatusBusy = false;

  /** @type {import('$app/forms').SubmitFunction} */
  function handleAdminStatusEnhance() {
    adminStatusBusy = true;
    return async ({ update }) => {
      try {
        await update();
      } finally {
        adminStatusBusy = false;
      }
    };
  }

  /** @type {{ id: number | string; date: string; time: string; dentistName: string; treatmentName?: string | null; durationMinutes?: number | null } | null} */
  let cancelling = null;

  /** @type {{ id: number | string; date: string; time: string; patientName: string; treatmentName?: string | null; durationMinutes?: number | null } | null} */
  let dentistCancelling = null;
  let dentistStatusBusy = false;
  /** @type {HTMLElement | null} */
  let dentistMessageEl = null;
  /** @type {import('./$types').ActionData | undefined} */
  let dentistFormWhenDialogOpened;

  /** @type {import('$app/forms').SubmitFunction} */
  function handleDentistStatusEnhance() {
    dentistStatusBusy = true;
    return async ({ update }) => {
      try {
        await update();
        await tick();
        window.scrollTo({ top: 0, behavior: "instant" });
        dentistMessageEl?.focus({ preventScroll: true });
      } finally {
        dentistStatusBusy = false;
      }
    };
  }

  async function closeDentistCancelDialog() {
    const submitted = form !== dentistFormWhenDialogOpened;
    dentistCancelling = null;
    if (!submitted) return;
    await tick();
    window.scrollTo({ top: 0, behavior: "instant" });
    dentistMessageEl?.focus({ preventScroll: true });
  }

  const STATUS_FILTERS = [
    { value: "ALL", label: "Todos" },
    { value: "SCHEDULED", label: "Programado" },
    { value: "IN_PROGRESS", label: "En curso" },
    { value: "COMPLETED", label: "Completado" },
    { value: "CANCELLED", label: "Cancelado" },
  ];

  /** @type {HTMLElement | null} */
  let messageEl = null;
  /** @type {import('./$types').ActionData | undefined} */
  let formWhenDialogOpened;

  /**
   * The cancel button that opened the dialog is gone after a submission, so the
   * result message takes focus. Dismissing leaves the dialog's native restore.
   */
  async function closeCancelDialog() {
    const submitted = form !== formWhenDialogOpened;
    cancelling = null;
    if (!submitted) return;
    await tick();
    // Start from the top so phones keep the result on screen.
    window.scrollTo({ top: 0, behavior: "instant" });
    messageEl?.focus({ preventScroll: true });
  }

  /** @type {{ form: HTMLFormElement; name: string } | null} */
  let pendingDelete = null;

  /**
   * Opens the in-page confirm dialog instead of the browser's confirm()
   * (design.md §6.1).
   * @param {any} event
   * @param {string} name
   */
  function requestDelete(event, name) {
    pendingDelete = { form: event.currentTarget, name };
  }

  let deleting = false;

  function confirmDelete() {
    if (deleting) return;
    const pending = pendingDelete;
    if (!pending) return;
    deleting = true;
    pending.form.submit();
  }

  function getPatientName(/** @type {any} */ patientId) {
    return resolvePatientName(patientId, data.patients, data.user);
  }

  function getDentistName(/** @type {any} */ dentistId) {
    const dentist = data.dentists.find(function (/** @type {any} */ d) {
      return d.id === dentistId;
    });
    return dentist
      ? "Dr/a. " + dentist.firstName + " " + dentist.lastName
      : "Odontólogo #" + dentistId;
  }

  /**
   * @param {any} dentistId
   * @returns {string}
   */
  function getDentistDisplay(dentistId) {
    const dentist = data.dentists.find(function (/** @type {any} */ d) {
      return d.id === dentistId;
    });
    return formatDentistDisplayName(dentist ?? { id: dentistId });
  }

  /**
   * @param {string} value
   * @returns {string}
   */
  function capitalize(value) {
    if (!value) return "";
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  /**
   * @param {string} status
   * @returns {{ cls: string; icon: string; label: string }}
   */
  function getPatientChipMeta(status) {
    if (status === "COMPLETED") {
      return {
        cls: "patient-chip-done",
        icon: "bi-check-circle",
        label: "Completado",
      };
    }
    if (status === "CANCELLED" || status === "CANCELED") {
      return {
        cls: "patient-chip-cancel",
        icon: "bi-slash-circle",
        label: "Cancelado",
      };
    }
    if (status === "IN_PROGRESS") {
      return {
        cls: "patient-chip-progress",
        icon: "bi-clock-history",
        label: "En curso",
      };
    }
    return {
      cls: "patient-chip-scheduled",
      icon: "bi-calendar-event",
      label: getStatusLabel(status) || "Programado",
    };
  }

  /**
   * @param {any} appointment
   * @returns {string}
   */
  function formatAppointmentDetail(appointment) {
    const base = `${appointmentTreatment(appointment)} · Con ${getDentistDisplay(appointment.dentistId)}`;
    const reason =
      typeof appointment.description === "string"
        ? appointment.description.trim()
        : "";
    return reason ? `${base} · ${reason}` : base;
  }

  /**
   * @param {any} patientId
   * @returns {string}
   */
  function getPatientDni(patientId) {
    const patient = (Array.isArray(data.patients) ? data.patients : []).find(
      (/** @type {any} */ p) => String(p.id) === String(patientId),
    );
    return patient?.cardIdentity ? String(patient.cardIdentity) : "";
  }

  $: isPatient = data.user?.role === "PATIENT";
  $: isDentist = data.user?.role === "DENTIST";
  $: isAdmin = data.user?.role === "ADMIN";
  $: clinicNow = data.clinicNowIso ? new Date(data.clinicNowIso) : new Date();
  $: clinicTodayIso = getClinicTodayIso(clinicNow);
  $: upcomingAppointments = isPatient
    ? data.appointments
        .filter((/** @type {any} */ a) =>
          isUpcomingPatientAppointment(a, clinicNow),
        )
        .sort(compareAppointmentsAsc)
    : [];
  $: historyAppointments = isPatient
    ? data.appointments
        .filter(
          (/** @type {any} */ a) => !isUpcomingPatientAppointment(a, clinicNow),
        )
        .sort(compareAppointmentsDesc)
    : [];

  $: dentistFilteredAppointments = isDentist
    ? sortDentistAgenda(
        data.appointments.filter((/** @type {any} */ appointment) => {
          if (statusFilter !== "ALL") {
            const normalized =
              appointment.status === "CANCELED"
                ? "CANCELLED"
                : appointment.status;
            if (normalized !== statusFilter) return false;
          }
          const search = searchQuery.trim().toLowerCase();
          if (!search) return true;
          const patientName = getPatientName(
            appointment.patientId,
          ).toLowerCase();
          const dni = getPatientDni(appointment.patientId).toLowerCase();
          const desc = (appointment.description || "").toLowerCase();
          const rawDate = (appointment.date || "").toLowerCase();
          const formattedDate = formatLocalDate(appointment.date).toLowerCase();
          const time = (appointment.time || "").toLowerCase();
          return (
            patientName.includes(search) ||
            dni.includes(search) ||
            desc.includes(search) ||
            rawDate.includes(search) ||
            formattedDate.includes(search) ||
            time.includes(search)
          );
        }),
        clinicTodayIso,
      )
    : [];

  $: adminMatchedAppointments = data.appointments.filter(
    function (/** @type {any} */ appointment) {
      if (statusFilter !== "ALL") {
        const normalized =
          appointment.status === "CANCELED" ? "CANCELLED" : appointment.status;
        if (normalized !== statusFilter) return false;
      }
      if (dentistFilter && String(appointment.dentistId) !== dentistFilter) {
        return false;
      }
      const search = searchQuery.toLowerCase();
      if (!search) return true;
      const patientName = getPatientName(appointment.patientId).toLowerCase();
      const dentistName = getDentistName(appointment.dentistId).toLowerCase();
      const desc = (appointment.description || "").toLowerCase();
      const rawDate = (appointment.date || "").toLowerCase();
      const formattedDate = formatLocalDate(appointment.date).toLowerCase();
      return (
        patientName.indexOf(search) !== -1 ||
        dentistName.indexOf(search) !== -1 ||
        desc.indexOf(search) !== -1 ||
        rawDate.indexOf(search) !== -1 ||
        formattedDate.indexOf(search) !== -1
      );
    },
  );
  $: filteredAppointments = isAdmin
    ? sortAdminAppointments(adminMatchedAppointments, clinicTodayIso)
    : adminMatchedAppointments;
</script>

<svelte:head>
  <title
    >{isPatient
      ? "Mis turnos | Dental Clinic"
      : isDentist
        ? "Agenda | Dental Clinic"
        : "Lista de Turnos | Dental Clinic"}</title
  >
</svelte:head>

{#if isPatient}
  <div class="patient-page">
    <div class="patient-wrap patient-narrow">
      <div class="patient-page-head">
        <h1>Mis turnos</h1>
        <a href="/appointments/add" class="btn btn-primary">Pedir turno</a>
      </div>

      <div id="turnos-msg" tabindex="-1" bind:this={messageEl}>
        {#if form?.cancelSuccess}
          <div class="alert alert-success mb-4" role="status">
            <i class="bi bi-check-circle me-2" aria-hidden="true"></i>
            Turno cancelado. El horario quedó libre para otra persona.
          </div>
        {:else if form?.cancelError}
          <div
            class="alert {'cancelConflict' in form && form.cancelConflict
              ? 'alert-warning'
              : 'alert-danger'} mb-4"
            role="alert"
          >
            {form.cancelError}
          </div>
        {/if}

        {#if data.partialWarning}
          <div class="alert alert-warning mb-4" role="status">
            {data.partialWarning}
          </div>
        {/if}
      </div>

      {#if data.error}
        <div class="patient-state">
          <EmptyState
            variant="error"
            title="No pudimos cargar tus turnos"
            message="Falló la conexión. Esto no significa que no tengas turnos."
            level={2}
          />
          <a href="/appointments" class="btn btn-primary">Reintentar</a>
        </div>
      {:else}
        <section class="patient-group" aria-labelledby="h-next">
          <h2 id="h-next">Próximos</h2>
          {#if upcomingAppointments.length > 0}
            <ul class="patient-tickets">
              {#each upcomingAppointments as appointment (appointment.id)}
                {@const dateParts = getClinicDateDisplayParts(appointment.date)}
                {@const longDate = formatClinicDateLong(appointment.date)}
                {@const dentistName = getDentistDisplay(appointment.dentistId)}
                <li class="patient-sheet patient-ticket">
                  <div class="patient-stamp" aria-hidden="true">
                    <b>{dateParts ? dateParts.dayNumber : "--"}</b>
                    <span>{dateParts ? dateParts.monthLong : ""}</span>
                  </div>
                  <div>
                    <h3>
                      {capitalize(longDate)}, {appointmentRange(appointment)}
                    </h3>
                    <p>{formatAppointmentDetail(appointment)}</p>
                  </div>
                  {#if canPatientCancelAppointment(appointment, clinicNow)}
                    <button
                      type="button"
                      class="btn btn-danger-outline"
                      aria-label="Cancelar turno del {longDate} a las {appointment.time}"
                      on:click={() => {
                        formWhenDialogOpened = form;
                        cancelling = {
                          id: appointment.id,
                          date: appointment.date,
                          time: appointment.time,
                          dentistName,
                          treatmentName: appointment.treatmentName,
                          durationMinutes: appointment.durationMinutes,
                        };
                      }}
                    >
                      Cancelar turno
                    </button>
                  {:else}
                    <span class="patient-cancel-note"
                      >Falta menos de una hora: para cancelarlo, comunicate con
                      la clínica.</span
                    >
                  {/if}
                </li>
              {/each}
            </ul>
          {:else}
            <div class="patient-sheet patient-state">
              <EmptyState
                title="No tenés turnos próximos"
                message="Cuando pidas uno, aparece acá."
                level={3}
              />
            </div>
          {/if}
        </section>

        <section class="patient-group" aria-labelledby="h-past">
          <h2 id="h-past">Historial</h2>
          {#if historyAppointments.length > 0}
            <ul class="patient-sheet patient-past">
              {#each historyAppointments as appointment, index (appointment.id ?? `past-${index}`)}
                {@const chip = getPatientChipMeta(appointment.status)}
                <li>
                  <div>
                    <strong
                      >{formatClinicDateFull(appointment.date)}, {appointmentRange(
                        appointment,
                      )}</strong
                    >
                    <span class="patient-past-detail"
                      >{formatAppointmentDetail(appointment)}</span
                    >
                  </div>
                  <span class="patient-chip {chip.cls}">
                    <i class="bi {chip.icon}" aria-hidden="true"></i>
                    {chip.label}
                  </span>
                </li>
              {/each}
            </ul>
          {:else}
            <p class="patient-sheet">Todavía no hay turnos anteriores.</p>
          {/if}
        </section>
      {/if}
    </div>
  </div>

  <PatientCancelDialog
    appointment={cancelling}
    action="?/cancel"
    busy={cancelBusy}
    onClose={closeCancelDialog}
    onBusyChange={(nextBusy) => (cancelBusy = nextBusy)}
  />
{:else if isDentist}
  <section class="dentist-page">
    <div class="dentist-wrap">
      <div class="dentist-page-head">
        <div class="dentist-head-title">
          <h1>Agenda</h1>
          <p class="dentist-head-meta">
            Todos tus turnos programados, en curso y pasados.
          </p>
        </div>
        <div class="dentist-head-actions">
          <a href="/appointments/add" class="btn btn-primary">
            <i class="bi bi-plus-lg" aria-hidden="true"></i>
            Programar turno
          </a>
        </div>
      </div>

      <div
        id="agenda-msg"
        class="dentist-msg-slot"
        tabindex="-1"
        bind:this={dentistMessageEl}
      >
        {#if form?.statusSuccess}
          <div class="alert alert-success" role="status">
            <div class="alert-msg">
              <i class="bi bi-check-circle" aria-hidden="true"></i>
              <div class="alert-body">
                <strong class="alert-title"
                  >{getDentistStatusSuccessMessage(form.updatedStatus)}</strong
                >
              </div>
            </div>
          </div>
        {:else if form?.statusError}
          <div
            class={form.statusConflict
              ? "alert alert-warning"
              : "alert alert-danger"}
            role="alert"
          >
            <div class="alert-msg">
              <i
                class={form.statusConflict
                  ? "bi bi-exclamation-triangle"
                  : "bi bi-exclamation-octagon"}
                aria-hidden="true"
              ></i>
              <div class="alert-body">
                <strong class="alert-title"
                  >{form.statusConflict
                    ? "No se pudo cambiar el estado"
                    : "Error al actualizar el turno"}</strong
                >
                <span class="alert-text">{form.statusError}</span>
              </div>
            </div>
          </div>
        {/if}

        {#if data.partialWarning}
          <div class="alert alert-warning" role="status">
            <div class="alert-msg">
              <i class="bi bi-exclamation-triangle" aria-hidden="true"></i>
              <div class="alert-body">
                <strong class="alert-title">Información parcial</strong>
                <span class="alert-text">{data.partialWarning}</span>
              </div>
            </div>
          </div>
        {/if}
      </div>

      {#if data.error}
        <div class="dentist-sheet">
          <EmptyState
            variant="error"
            title="No pudimos cargar tu agenda"
            message="Falló la conexión. Intentá nuevamente en unos segundos."
            level={2}
          />
          <div class="dentist-state-actions">
            <a
              href="/appointments"
              class="btn btn-primary"
              data-sveltekit-reload
            >
              Reintentar
            </a>
          </div>
        </div>
      {:else}
        <div class="dentist-toolbar">
          <div class="dentist-search-box">
            <i class="bi bi-search dentist-search-icon" aria-hidden="true"></i>
            <input
              type="search"
              id="agenda-search"
              class="dentist-search-input"
              placeholder="Buscar paciente, DNI, fecha o motivo…"
              aria-label="Buscar en la agenda"
              bind:value={searchQuery}
            />
            {#if searchQuery}
              <button
                type="button"
                class="dentist-search-clear"
                aria-label="Limpiar búsqueda"
                on:click={() => {
                  searchQuery = "";
                  document.getElementById("agenda-search")?.focus();
                }}
              >
                <i class="bi bi-x-lg" aria-hidden="true"></i>
              </button>
            {/if}
          </div>
          <p class="dentist-result-count" aria-live="polite">
            {dentistFilteredAppointments.length}
            {dentistFilteredAppointments.length === 1 ? "turno" : "turnos"}
          </p>
        </div>

        <div
          class="dentist-filter-rail"
          role="group"
          aria-label="Filtrar turnos por estado"
        >
          {#each STATUS_FILTERS as option (option.value)}
            <button
              type="button"
              class="dentist-filter-chip"
              aria-pressed={statusFilter === option.value}
              on:click={() => (statusFilter = option.value)}
            >
              {option.label}
            </button>
          {/each}
        </div>

        {#if dentistFilteredAppointments.length > 0}
          <div class="dentist-table-region">
            <div class="dentist-sheet dentist-sheet-table">
              <!-- svelte-ignore a11y-no-redundant-roles -->
              <table class="dentist-data-table" role="table">
                <caption class="visually-hidden">Agenda de turnos</caption>
                <!-- svelte-ignore a11y-no-redundant-roles -->
                <thead role="rowgroup">
                  <!-- svelte-ignore a11y-no-redundant-roles -->
                  <tr role="row">
                    <th scope="col" role="columnheader">Fecha</th>
                    <th scope="col" role="columnheader">Hora</th>
                    <th scope="col" role="columnheader">Paciente</th>
                    <th scope="col" role="columnheader">Motivo</th>
                    <th scope="col" role="columnheader">Estado</th>
                    <th
                      scope="col"
                      role="columnheader"
                      class="dentist-col-actions">Acciones</th
                    >
                  </tr>
                </thead>
                <!-- svelte-ignore a11y-no-redundant-roles -->
                <tbody role="rowgroup">
                  {#each dentistFilteredAppointments as appointment, index (appointment.id ?? `dentist-idx-${index}`)}
                    {@const chip = getDentistStatusChipMeta(appointment.status)}
                    {@const patientName = getPatientName(appointment.patientId)}
                    {@const hasOtherActive = Boolean(
                      findInProgressAppointment(
                        data.appointments,
                        appointment.id,
                      ),
                    )}
                    {@const quickActions = getDentistQuickActions(
                      appointment,
                      hasOtherActive,
                    )}
                    <!-- svelte-ignore a11y-no-redundant-roles -->
                    <tr role="row">
                      <td
                        data-label="Fecha"
                        role="cell"
                        class="dentist-cell-nowrap"
                        >{formatLocalDate(appointment.date) || "N/A"}</td
                      >
                      <td
                        data-label="Hora"
                        role="cell"
                        class="dentist-cell-nowrap"
                      >
                        <AppointmentSlot {appointment} />
                      </td>
                      <td data-label="Paciente" role="cell">{patientName}</td>
                      <td
                        data-label="Motivo"
                        role="cell"
                        class="dentist-cell-muted"
                        >{appointment.description ||
                          "Sin motivo registrado"}</td
                      >
                      <td data-label="Estado" role="cell">
                        <span class="dentist-chip {chip.cls}">
                          <i class="bi {chip.icon}" aria-hidden="true"></i>
                          {chip.label}
                        </span>
                      </td>
                      <td
                        data-label="Acciones"
                        role="cell"
                        class="dentist-cell-actions"
                      >
                        <div class="dentist-row-action-group">
                          {#each quickActions as act (act.status)}
                            {#if act.isCancelDialog}
                              <button
                                type="button"
                                class="btn btn-danger-outline dentist-btn-compact"
                                disabled={dentistStatusBusy}
                                aria-label="Cancelar turno de {patientName} ({appointment.time})"
                                on:click={() => {
                                  dentistFormWhenDialogOpened = form;
                                  dentistCancelling = {
                                    id: appointment.id,
                                    date: appointment.date,
                                    time: appointment.time,
                                    patientName,
                                    treatmentName: appointment.treatmentName,
                                    durationMinutes:
                                      appointment.durationMinutes,
                                  };
                                }}
                              >
                                {act.label}
                              </button>
                            {:else}
                              <form
                                method="POST"
                                action="?/updateStatus"
                                class="dentist-inline-form"
                                use:enhance={handleDentistStatusEnhance}
                              >
                                <input
                                  type="hidden"
                                  name="id"
                                  value={appointment.id}
                                />
                                <input
                                  type="hidden"
                                  name="status"
                                  value={act.status}
                                />
                                <button
                                  type="submit"
                                  class={act.variant === "primary"
                                    ? "btn btn-primary dentist-btn-compact"
                                    : "btn btn-outline-primary dentist-btn-compact"}
                                  disabled={dentistStatusBusy}
                                  aria-label="{act.label} turno de {patientName} ({appointment.time})"
                                >
                                  {#if act.icon}
                                    <i class="bi {act.icon}" aria-hidden="true"
                                    ></i>
                                  {/if}
                                  {act.label}
                                </button>
                              </form>
                            {/if}
                          {/each}
                          {#if !isTerminalAppointmentStatus(appointment.status)}
                            <a
                              href="/appointments/edit/{appointment.id}"
                              class="btn btn-icon btn-outline-primary dentist-btn-icon-quiet"
                              title="Editar turno"
                              aria-label="Editar turno de {patientName} ({appointment.time})"
                            >
                              <i class="bi bi-pencil" aria-hidden="true"></i>
                            </a>
                          {:else if quickActions.length === 0}
                            <span
                              class="dentist-cell-muted"
                              aria-label="Sin acciones disponibles">—</span
                            >
                          {/if}
                        </div>
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          </div>
        {:else}
          <div class="dentist-sheet">
            <EmptyState
              title="No hay turnos para ese filtro"
              message="Probá con otra búsqueda o limpiá el filtro de estado."
              level={2}
            />
          </div>
        {/if}
      {/if}
    </div>
  </section>

  <DentistCancelDialog
    appointment={dentistCancelling}
    action="?/updateStatus"
    busy={dentistStatusBusy}
    onClose={closeDentistCancelDialog}
    onBusyChange={(nextBusy) => (dentistStatusBusy = nextBusy)}
  />
{:else}
  <div class="main-content">
    <div class="list-wrap">
      <div class="content-card">
        <ListPageHeader
          title="Lista de Turnos"
          bind:searchQuery
          searchLabel="Buscar turno"
          searchPlaceholder="Paciente, odontólogo, fecha o descripción..."
          resultCount={filteredAppointments.length}
          addHref="/appointments/add"
          addLabel="Programar Turno"
          canAdd={true}
        />

        {#if data.error}
          <div
            class="alert alert-danger d-flex align-items-center justify-content-between flex-wrap gap-2"
            role="alert"
          >
            <span>{data.error}</span>
            <a href="/appointments" class="btn btn-sm btn-outline-danger">
              Reintentar
            </a>
          </div>
        {/if}

        {#if data.partialWarning}
          <div class="alert alert-warning" role="status">
            {data.partialWarning}
          </div>
        {/if}

        {#if form?.error}
          <div class="alert alert-danger" role="alert">{form.error}</div>
        {:else if form?.success}
          <div class="alert alert-success" role="status">
            <i class="bi bi-check-circle me-2" aria-hidden="true"></i>
            Turno eliminado correctamente.
          </div>
        {:else if form?.statusError}
          <div
            class="alert {'statusConflict' in form && form.statusConflict
              ? 'alert-warning'
              : 'alert-danger'}"
            role="alert"
          >
            {form.statusError}
          </div>
        {:else if form?.statusSuccess}
          <div class="alert alert-success" role="status">
            <i class="bi bi-check-circle me-2" aria-hidden="true"></i>
            Estado del turno actualizado.
          </div>
        {/if}

        <div class="admin-list-toolbar">
          <div
            class="status-filter-chips mb-0"
            role="group"
            aria-label="Filtrar turnos por estado"
          >
            {#each STATUS_FILTERS as option (option.value)}
              <button
                type="button"
                class="status-filter-chip"
                aria-pressed={statusFilter === option.value}
                on:click={() => (statusFilter = option.value)}
              >
                {option.label}
              </button>
            {/each}
          </div>

          {#if isAdmin && data.dentists.length > 0}
            <div class="admin-dentist-filter">
              <label for="admin-dentist-filter">Odontólogo</label>
              <select
                id="admin-dentist-filter"
                class="form-select"
                bind:value={dentistFilter}
              >
                <option value="">Todos los odontólogos</option>
                {#each data.dentists as dentist (dentist.id)}
                  <option value={String(dentist.id)}>
                    {dentist.firstName}
                    {dentist.lastName}
                  </option>
                {/each}
              </select>
            </div>
          {/if}
        </div>

        <!-- Tabla de citas -->
        {#if filteredAppointments.length > 0}
          <!-- svelte-ignore a11y-no-noninteractive-tabindex -->
          <!-- tabindex="0" lets keyboard-only users scroll the overflowing table horizontally. -->
          <div
            class="table-container"
            tabindex="0"
            role="region"
            aria-labelledby="admin-appointments-table-caption"
          >
            <!-- svelte-ignore a11y-no-redundant-roles -->
            <!-- role is redundant on desktop but load-bearing below 768px, where
               display:block strips the implicit table roles. See tables.css. -->
            <table class="table table-striped table-hover mb-0" role="table">
              <caption
                id="admin-appointments-table-caption"
                class="visually-hidden">Lista de turnos</caption
              >
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Fecha</th>
                  <th scope="col">Hora</th>
                  <th scope="col">Paciente</th>
                  <th scope="col">Odontólogo</th>
                  <th scope="col">Descripción</th>
                  <th scope="col">Estado</th>
                  <th scope="col" class="text-center">Acciones</th>
                </tr>
              </thead>
              <!-- svelte-ignore a11y-no-redundant-roles -->
              <tbody role="rowgroup">
                {#each filteredAppointments as appointment, index (appointment.id ?? `idx-${index}`)}
                  {@const isTodayRow =
                    isAdmin && appointment.date === clinicTodayIso}
                  {@const rowConflict = isAdmin
                    ? findActiveConflictForUpcoming(
                        appointment,
                        null,
                        data.appointments,
                      )
                    : null}
                  <!-- svelte-ignore a11y-no-redundant-roles -->
                  <tr role="row" class:admin-today-row={isTodayRow}>
                    <td data-label="#" role="cell">{index + 1}</td>
                    <td data-label="Fecha" role="cell">
                      <span>{formatLocalDate(appointment.date) || "N/A"}</span>
                      {#if isTodayRow}
                        <span class="admin-chip-today">Hoy</span>
                      {/if}
                    </td>
                    <td data-label="Hora" role="cell">
                      <AppointmentSlot {appointment} />
                    </td>
                    <td data-label="Paciente" role="cell"
                      >{getPatientName(appointment.patientId)}</td
                    >
                    <td data-label="Odontólogo" role="cell"
                      >{getDentistName(appointment.dentistId)}</td
                    >
                    <td data-label="Descripción" role="cell"
                      ><span class="cell-truncate"
                        >{appointment.description || ""}</span
                      ></td
                    >
                    <td data-label="Estado" role="cell">
                      <span class="badge {getStatusClass(appointment.status)}"
                        >{getStatusLabel(appointment.status) ||
                          "Programado"}</span
                      >
                    </td>
                    <td data-label="Acciones" role="cell" class="text-center">
                      <div class="admin-row-actions">
                        {#if isAdmin && appointment.status === "SCHEDULED"}
                          <form
                            method="POST"
                            action="?/updateStatus"
                            class="admin-inline-form"
                            use:enhance={handleAdminStatusEnhance}
                          >
                            <input
                              type="hidden"
                              name="id"
                              value={appointment.id}
                            />
                            <input
                              type="hidden"
                              name="status"
                              value="IN_PROGRESS"
                            />
                            <button
                              type="submit"
                              class="btn btn-sm btn-outline-primary admin-btn-compact"
                              disabled={Boolean(rowConflict) || adminStatusBusy}
                              aria-label={rowConflict
                                ? `Iniciar no disponible para ${getPatientName(appointment.patientId)} (${appointment.time}): ya hay un turno en curso`
                                : `Iniciar turno de ${getPatientName(appointment.patientId)} (${appointment.time})`}
                            >
                              <i class="bi bi-play-fill" aria-hidden="true"></i>
                              Iniciar
                            </button>
                          </form>
                        {:else if isAdmin && appointment.status === "IN_PROGRESS"}
                          <form
                            method="POST"
                            action="?/updateStatus"
                            class="admin-inline-form"
                            use:enhance={handleAdminStatusEnhance}
                          >
                            <input
                              type="hidden"
                              name="id"
                              value={appointment.id}
                            />
                            <input
                              type="hidden"
                              name="status"
                              value="COMPLETED"
                            />
                            <button
                              type="submit"
                              class="btn btn-sm admin-btn-active-action admin-btn-compact"
                              disabled={adminStatusBusy}
                              aria-label="Completar turno de {getPatientName(
                                appointment.patientId,
                              )} ({appointment.time})"
                            >
                              <i class="bi bi-check-lg" aria-hidden="true"></i>
                              Completar
                            </button>
                          </form>
                        {/if}
                        {#if !isTerminalAppointmentStatus(appointment.status) && (data.user?.role === "ADMIN" || (data.user?.role === "DENTIST" && appointment.dentistId === data.user?.id))}
                          <a
                            href="/appointments/edit/{appointment.id}"
                            class="btn btn-sm btn-outline-primary"
                            title="Editar"
                            aria-label="Editar turno de {getPatientName(
                              appointment.patientId,
                            )}"
                          >
                            <i class="bi bi-pencil" aria-hidden="true"></i>
                          </a>
                        {/if}
                        {#if data.user?.role === "ADMIN"}
                          <form
                            method="POST"
                            action="?/delete"
                            on:submit|preventDefault={(e) =>
                              requestDelete(
                                e,
                                `el turno de ${getPatientName(appointment.patientId)} (${formatLocalDate(appointment.date)}, ${appointmentRange(appointment)}, ${appointmentTreatment(appointment)})`,
                              )}
                          >
                            <input
                              type="hidden"
                              name="id"
                              value={appointment.id}
                            />
                            <button
                              type="submit"
                              class="btn btn-sm btn-danger-outline"
                              title="Eliminar"
                              aria-label="Eliminar turno de {getPatientName(
                                appointment.patientId,
                              )}"
                            >
                              <i class="bi bi-trash" aria-hidden="true"></i>
                            </button>
                          </form>
                        {/if}
                        {#if data.user?.role !== "ADMIN" && !(data.user?.role === "DENTIST" && appointment.dentistId === data.user?.id)}
                          <span
                            class="text-token-muted"
                            title="Solo la clínica o tu odontólogo pueden modificar un turno"
                            >—</span
                          >
                        {/if}
                      </div>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {:else}
          <EmptyState
            title="No se encontraron turnos"
            message="Programá un turno o modificá tu búsqueda."
            icon="bi-calendar-event"
          />
        {/if}
      </div>
    </div>
  </div>

  <ConfirmDialog
    open={!!pendingDelete}
    busy={deleting}
    title="Eliminar turno"
    message={pendingDelete
      ? `¿Querés eliminar ${pendingDelete.name}? Esta acción no se puede deshacer.`
      : ""}
    on:confirm={confirmDelete}
    on:cancel={() => (pendingDelete = null)}
  />
{/if}
