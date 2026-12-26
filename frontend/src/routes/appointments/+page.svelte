<script>
  import { tick } from "svelte";
  import ListPageHeader from "#lib/components/ListPageHeader.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import ConfirmDialog from "#lib/components/ConfirmDialog.svelte";
  import PatientCancelDialog from "#lib/components/PatientCancelDialog.svelte";
  import {
    compareAppointmentsAsc,
    compareAppointmentsDesc,
    formatClinicDateFull,
    formatClinicDateLong,
    formatDentistDisplayName,
    getClinicDateDisplayParts,
    isUpcomingPatientAppointment,
  } from "#lib/utils/clinicClock.js";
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
  let cancelBusy = false;

  /** @type {{ id: number | string; date: string; time: string; dentistName: string } | null} */
  let cancelling = null;

  const STATUS_FILTERS = [
    { value: "ALL", label: "Todos" },
    { value: "SCHEDULED", label: "Programada" },
    { value: "IN_PROGRESS", label: "En curso" },
    { value: "COMPLETED", label: "Completada" },
    { value: "CANCELLED", label: "Cancelada" },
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
        label: "Completada",
      };
    }
    if (status === "CANCELLED" || status === "CANCELED") {
      return {
        cls: "patient-chip-cancel",
        icon: "bi-slash-circle",
        label: "Cancelada",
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
      label: getStatusLabel(status) || "Programada",
    };
  }

  /**
   * @param {any} appointment
   * @returns {string}
   */
  function formatAppointmentDetail(appointment) {
    const base = `Con ${getDentistDisplay(appointment.dentistId)}`;
    const reason =
      typeof appointment.description === "string"
        ? appointment.description.trim()
        : "";
    return reason ? `${base} · ${reason}` : base;
  }

  $: isPatient = data.user?.role === "PATIENT";
  $: clinicNow = data.clinicNowIso ? new Date(data.clinicNowIso) : new Date();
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

  $: filteredAppointments = data.appointments.filter(
    function (/** @type {any} */ appointment) {
      if (statusFilter !== "ALL") {
        const normalized =
          appointment.status === "CANCELED" ? "CANCELLED" : appointment.status;
        if (normalized !== statusFilter) return false;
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
</script>

<svelte:head>
  <title
    >{isPatient
      ? "Mis turnos | Dental Clinic"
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
                    <h3>{capitalize(longDate)}, {appointment.time}</h3>
                    <p>{formatAppointmentDetail(appointment)}</p>
                  </div>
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
                      };
                    }}
                  >
                    Cancelar turno
                  </button>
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
                      >{formatClinicDateFull(appointment.date)}, {appointment.time}</strong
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
{:else}
  <div class="main-content">
    <div class="container">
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
        {/if}

        <div
          class="status-filter-chips"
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

        <!-- Tabla de citas -->
        {#if filteredAppointments.length > 0}
          <div class="table-container">
            <!-- svelte-ignore a11y-no-redundant-roles -->
            <!-- role is redundant on desktop but load-bearing below 768px, where
               display:block strips the implicit table roles. See tables.css. -->
            <table class="table table-striped table-hover mb-0" role="table">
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
                  <!-- svelte-ignore a11y-no-redundant-roles -->
                  <tr role="row">
                    <td data-label="#" role="cell">{index + 1}</td>
                    <td data-label="Fecha" role="cell"
                      >{formatLocalDate(appointment.date) || "N/A"}</td
                    >
                    <td data-label="Hora" role="cell"
                      >{appointment.time || "N/A"}</td
                    >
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
                          "Programada"}</span
                      >
                    </td>
                    <td data-label="Acciones" role="cell" class="text-center">
                      <div class="d-flex justify-content-center gap-2">
                        {#if data.user?.role === "ADMIN" || (data.user?.role === "DENTIST" && appointment.dentistId === data.user?.id)}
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
                                `el turno de ${getPatientName(appointment.patientId)}`,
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
