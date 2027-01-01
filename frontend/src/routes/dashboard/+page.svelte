<script>
  import { onDestroy } from "svelte";
  import { invalidateAll } from "$app/navigation";
  import { deserialize } from "$app/forms";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import ConfirmDialog from "#lib/components/ConfirmDialog.svelte";
  import {
    appointmentRange,
    appointmentTreatment,
  } from "#lib/utils/booking.js";
  import {
    buildDailyLoadItems,
    buildDentistBreakdownItems,
    buildStatusBreakdownItems,
    describeDashboardFilters,
    findActiveConflictForUpcoming,
    formatDayMonthShort,
    formatUpcomingDayLabel,
  } from "#lib/utils/adminDashboard.js";
  import {
    formatClinicDateFull,
    getClinicTodayIso,
  } from "#lib/utils/clinicClock.js";
  import {
    exportAppointmentsCsv,
    getStatusLabel,
  } from "#lib/utils/formatters.js";

  /** @type {import('./$types').PageData} */
  export let data;

  $: snapshot = data.snapshot;
  $: errorMsg = data.error;
  $: dentists = data.dentists || [];
  $: filters = data.filters || { from: null, to: null, dentistId: null };
  $: filterError = data.filterError;
  $: statusBreakdown = snapshot?.statusBreakdown || [];
  $: dentistBreakdown = snapshot?.dentistBreakdown || [];
  $: upcomingAppointments = snapshot?.upcomingAppointments || [];
  $: dailyLoad = snapshot?.dailyLoad || [];
  $: dailyLoadCapped = Boolean(snapshot?.dailyLoadCapped);
  $: inProgressByDentist = snapshot?.inProgressByDentist || [];
  $: todayCancelledAppointments = Number(
    snapshot?.todayCancelledAppointments || 0,
  );
  $: hasActiveFilters =
    !filterError && Boolean(filters.from || filters.to || filters.dentistId);
  $: activeFilterSummary = describeDashboardFilters(filters, dentists);
  $: dailyLoadHeading =
    hasActiveFilters && (filters.from || filters.to)
      ? "Turnos por día hábil"
      : "Próximos 7 días hábiles";
  $: clinicNow = data.clinicNowIso ? new Date(data.clinicNowIso) : new Date();
  $: clinicTodayIso = getClinicTodayIso(clinicNow);
  $: currentDateLabel = formatClinicDateFull(clinicTodayIso);

  $: dailyItems = buildDailyLoadItems(dailyLoad, clinicTodayIso);
  $: dentistItems = buildDentistBreakdownItems(dentistBreakdown);
  $: statusItems = buildStatusBreakdownItems(statusBreakdown, getStatusLabel);

  $: hasDailyData = dailyItems.some((item) => item.count > 0);
  $: hasDentistData = dentistItems.some((item) => item.count > 0);
  $: hasStatusData = statusItems.some((item) => item.count > 0);
  $: showBreakdowns = !(
    Number(snapshot?.totalAppointments || 0) === 0 && !hasActiveFilters
  );
  $: exportDisabled = Boolean(errorMsg) || upcomingAppointments.length === 0;

  $: emptyContextTitle = hasActiveFilters
    ? "Sin turnos para los filtros elegidos"
    : "Todavía no hay turnos registrados";
  $: emptyContextText = hasActiveFilters
    ? "Probá ampliar las fechas o limpiar los filtros."
    : "Cuando cargues turnos aparecerán aquí.";

  let refreshing = false;
  let mutating = false;
  /** @type {string | null} */
  let statusError = null;
  let statusConflict = false;
  /** @type {string | null} */
  let statusSuccess = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let successTimer = null;
  /** @type {HTMLElement | null} */
  let msgSlotEl = null;
  /** @type {{ id: any; patientName: string; time: string; treatmentName?: string | null; durationMinutes?: number | null } | null} */
  let pendingCancel = null;

  /**
   * @param {string} message
   */
  function showSuccess(message) {
    statusSuccess = message;
    if (successTimer) clearTimeout(successTimer);
    successTimer = setTimeout(() => {
      statusSuccess = null;
    }, 6000);
  }

  /**
   * @param {any} appointment
   */
  function requestCancel(appointment) {
    pendingCancel = {
      id: appointment.id,
      patientName: appointment.patientName,
      time: appointment.time,
      treatmentName: appointment.treatmentName,
      durationMinutes: appointment.durationMinutes,
    };
  }

  async function confirmCancel() {
    const pending = pendingCancel;
    pendingCancel = null;
    if (!pending) return;
    await updateStatus(pending.id, "CANCELLED");
  }

  /**
   * @param {any} id
   * @param {string} newStatus
   */
  async function updateStatus(id, newStatus) {
    if (mutating || refreshing) return;
    mutating = true;
    statusError = null;
    statusConflict = false;
    statusSuccess = null;
    const formData = new FormData();
    formData.append("id", id);
    formData.append("status", newStatus);

    try {
      const signal =
        typeof AbortSignal !== "undefined" &&
        typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(10_000)
          : undefined;
      const res = await fetch("?/updateStatus", {
        method: "POST",
        headers: { Accept: "application/json" },
        body: formData,
        ...(signal ? { signal } : {}),
      });
      if (
        res.status === 401 ||
        (res.redirected && res.url && res.url.includes("/login"))
      ) {
        window.location.assign("/login?redirectTo=%2Fdashboard");
        return;
      }
      if (res.status >= 500) {
        statusError =
          "No pudimos confirmar si el estado del turno se actualizó. Refrescá el dashboard para comprobarlo.";
        statusConflict = false;
        msgSlotEl?.focus();
        return;
      }
      const rawText = await res.text();
      /** @type {any} */
      let result = null;
      try {
        result = deserialize(rawText);
      } catch {
        result = null;
      }
      if (result?.type === "redirect") {
        window.location.assign(
          result.location || "/login?redirectTo=%2Fdashboard",
        );
        return;
      }
      if (result?.type === "success") {
        statusError = null;
        statusConflict = false;
        showSuccess("Estado del turno actualizado");
        await invalidateAll();
      } else if (result?.type === "failure") {
        statusError = String(
          result.data?.statusError ||
            "No pudimos actualizar el estado del turno.",
        );
        statusConflict = Boolean(result.data?.statusConflict);
      } else {
        statusError =
          "No pudimos confirmar si el estado del turno se actualizó. Refrescá el dashboard para comprobarlo.";
        statusConflict = false;
      }
      msgSlotEl?.focus();
    } catch {
      statusError =
        "No pudimos confirmar si el estado del turno se actualizó. Refrescá el dashboard para comprobarlo.";
      statusConflict = false;
      msgSlotEl?.focus();
    } finally {
      mutating = false;
    }
  }

  async function handleRefresh() {
    if (refreshing || mutating) return;
    refreshing = true;
    statusError = null;
    statusConflict = false;
    try {
      await invalidateAll();
      if (!data.error) {
        showSuccess("Dashboard actualizado");
      }
    } catch {
      statusError =
        "No pudimos actualizar los datos del dashboard. Intentá nuevamente.";
    } finally {
      refreshing = false;
    }
  }

  function exportCsv() {
    if (!exportAppointmentsCsv(upcomingAppointments)) {
      statusError = "No hay datos para exportar";
      msgSlotEl?.focus();
    }
  }

  /**
   * Formats conflict date/time concisely (omits date when on the same day).
   * @param {{ patientName: string, date: string, time: string, treatmentName?: string | null, durationMinutes?: number | null }} conflict
   * @param {string} appointmentDate
   * @returns {string}
   */
  function formatConflictMessage(conflict, appointmentDate) {
    const range = appointmentRange(conflict);
    const when =
      conflict.date && conflict.date !== appointmentDate
        ? `${formatDayMonthShort(conflict.date)} ${range}`
        : range;
    return `En curso con ${conflict.patientName} (${when}, ${appointmentTreatment(conflict)})`;
  }

  onDestroy(() => {
    if (successTimer) {
      clearTimeout(successTimer);
      successTimer = null;
    }
  });
</script>

<svelte:head>
  <title>Dashboard | Dental Clinic</title>
</svelte:head>

<section class="admin-page">
  <div class="admin-wrap">
    <div class="admin-page-head">
      <div class="admin-head-title">
        <h1>Dashboard</h1>
        <p class="admin-head-meta">
          {currentDateLabel} · Administración
        </p>
      </div>
      <div class="admin-head-actions">
        <button
          type="button"
          class="btn btn-outline-primary"
          disabled={refreshing || mutating}
          on:click={handleRefresh}
        >
          <i class="bi bi-arrow-repeat" aria-hidden="true"></i>
          {refreshing ? "Actualizando..." : "Refrescar"}
        </button>
        <button
          type="button"
          class="btn btn-outline-primary"
          disabled={exportDisabled}
          on:click={exportCsv}
        >
          <i class="bi bi-download" aria-hidden="true"></i>
          Exportar CSV
        </button>
      </div>
    </div>

    <div
      id="dash-msg"
      class="admin-msg-slot"
      tabindex="-1"
      bind:this={msgSlotEl}
    >
      {#if statusError}
        <div
          id="status-error"
          class="alert {statusConflict ? 'alert-warning' : 'alert-danger'}"
          role="alert"
        >
          <i
            class="bi {statusConflict
              ? 'bi-exclamation-circle'
              : 'bi-exclamation-triangle'} me-2"
            aria-hidden="true"
          ></i>
          <span>{statusError}</span>
        </div>
      {/if}

      {#if data.partialWarning}
        <div class="alert alert-warning" role="status">
          <i class="bi bi-exclamation-circle me-2" aria-hidden="true"></i>
          <span>{data.partialWarning}</span>
        </div>
      {/if}

      {#if statusSuccess}
        <div class="alert alert-success" role="status">
          <i class="bi bi-check-circle me-2" aria-hidden="true"></i>
          <span>{statusSuccess}</span>
        </div>
      {/if}

      {#if filterError}
        <div id="filter-error" class="alert alert-danger" role="alert">
          <i class="bi bi-exclamation-circle me-2" aria-hidden="true"></i>
          <span>{filterError}</span>
        </div>
      {/if}
    </div>

    {#if errorMsg}
      <div id="error-message" class="admin-sheet" role="alert">
        <EmptyState
          variant="error"
          title="No pudimos cargar el dashboard"
          message="Falló la conexión con el servidor. Los datos de la clínica siguen intactos."
          level={2}
        />
        <div class="admin-state-actions">
          <a href="/dashboard" class="btn btn-primary" data-sveltekit-reload>
            Reintentar
          </a>
        </div>
      </div>
    {:else}
      <search aria-label="Filtrar métricas del dashboard">
        <form method="GET" id="dashboard-filters" class="admin-filter-bar">
          <div class="admin-filter-field">
            <label for="filter-from">Desde</label>
            <input
              type="date"
              id="filter-from"
              name="from"
              class="form-control"
              value={filters.from ?? ""}
              aria-invalid={filterError ? "true" : undefined}
              aria-describedby={filterError ? "filter-error" : undefined}
            />
          </div>
          <div class="admin-filter-field">
            <label for="filter-to">Hasta</label>
            <input
              type="date"
              id="filter-to"
              name="to"
              class="form-control"
              value={filters.to ?? ""}
              aria-invalid={filterError ? "true" : undefined}
              aria-describedby={filterError ? "filter-error" : undefined}
            />
          </div>
          <div class="admin-filter-field">
            <label for="filter-dentist">Odontólogo</label>
            <select
              id="filter-dentist"
              name="dentistId"
              class="form-select"
              aria-invalid={filterError ? "true" : undefined}
              aria-describedby={filterError ? "filter-error" : undefined}
            >
              <option value="" selected={!filters.dentistId}>Todos</option>
              {#each dentists as dentist (dentist.id)}
                <option
                  value={dentist.id}
                  selected={String(dentist.id) ===
                    String(filters.dentistId ?? "")}
                >
                  {dentist.firstName}
                  {dentist.lastName}
                </option>
              {/each}
            </select>
          </div>
          <div class="admin-filter-actions">
            <button type="submit" id="apply-filters" class="btn btn-primary">
              Filtrar
            </button>
            <a href="/dashboard" class="btn btn-outline-primary">Limpiar</a>
          </div>
          {#if hasActiveFilters && activeFilterSummary}
            <div class="admin-filter-summary" role="status">
              <strong>Filtro activo:</strong>
              <span>{activeFilterSummary}</span>
            </div>
          {/if}
        </form>
      </search>

      <div
        id="stats-cards"
        class="admin-sheet admin-kpi-strip"
        role="group"
        aria-label="Resumen de métricas"
      >
        <div class="admin-kpi-cell">
          <div class="admin-kpi-top">
            <span class="admin-kpi-label">
              <i class="bi bi-clock" aria-hidden="true"></i>
              Turnos hoy
            </span>
            {#if hasActiveFilters}
              <span class="admin-kpi-scope">Filtrado</span>
            {/if}
          </div>
          <span class="admin-kpi-value" data-stat="todayAppointments">
            {snapshot.todayAppointments || 0}
          </span>
          {#if todayCancelledAppointments > 0}
            <span class="admin-kpi-sub">
              +{todayCancelledAppointments}
              {todayCancelledAppointments === 1 ? "cancelado" : "cancelados"}
            </span>
          {/if}
        </div>

        <div class="admin-kpi-cell">
          <div class="admin-kpi-top">
            <span class="admin-kpi-label">
              <i class="bi bi-calendar-check" aria-hidden="true"></i>
              Total turnos
            </span>
            {#if hasActiveFilters}
              <span class="admin-kpi-scope">Filtrado</span>
            {/if}
          </div>
          <span class="admin-kpi-value" data-stat="totalAppointments">
            {snapshot.totalAppointments || 0}
          </span>
        </div>

        <div class="admin-kpi-cell">
          <div class="admin-kpi-top">
            <span class="admin-kpi-label">
              <i class="bi bi-person-badge" aria-hidden="true"></i>
              Odontólogos
            </span>
            {#if hasActiveFilters}
              <span class="admin-kpi-scope">Global</span>
            {/if}
          </div>
          <span class="admin-kpi-value" data-stat="totalDentists">
            {snapshot.totalDentists || 0}
          </span>
        </div>

        <div class="admin-kpi-cell">
          <div class="admin-kpi-top">
            <span class="admin-kpi-label">
              <i class="bi bi-people" aria-hidden="true"></i>
              Pacientes
            </span>
            {#if hasActiveFilters}
              <span class="admin-kpi-scope">Global</span>
            {/if}
          </div>
          <span class="admin-kpi-value" data-stat="totalPatients">
            {snapshot.totalPatients || 0}
          </span>
        </div>
      </div>

      <div class="admin-dash-grid">
        <section class="admin-sheet" aria-labelledby="upcoming-h">
          <div class="admin-panel-head">
            <h2 id="upcoming-h">Próximos turnos</h2>
          </div>

          {#if refreshing}
            <div aria-busy="true" aria-label="Actualizando próximos turnos">
              {#each [0, 1, 2] as row (row)}
                <div class="admin-skeleton-row" aria-hidden="true">
                  <div class="admin-skeleton-line admin-skeleton-name"></div>
                  <div class="admin-skeleton-line admin-skeleton-meta"></div>
                </div>
              {/each}
            </div>
          {:else if upcomingAppointments.length > 0}
            <ul
              id="upcoming-appointments"
              class="admin-upcoming-list"
              aria-label="Próximos turnos"
            >
              {#each upcomingAppointments as appointment (appointment.id)}
                {@const conflict = findActiveConflictForUpcoming(
                  appointment,
                  inProgressByDentist,
                  upcomingAppointments,
                )}
                {@const target = `${appointment.patientName} (${appointment.time})`}
                <li class="admin-upcoming-item" data-id={appointment.id}>
                  <div class="admin-upcoming-clock">
                    <span class="admin-upcoming-time"
                      >{appointmentRange(appointment)}</span
                    >
                    <span class="admin-upcoming-day">
                      {formatUpcomingDayLabel(appointment.date, clinicTodayIso)}
                    </span>
                  </div>
                  <div class="admin-upcoming-main">
                    <div class="admin-upcoming-head">
                      <span class="admin-upcoming-patient">
                        {appointment.patientName}
                      </span>
                      {#if appointment.status === "IN_PROGRESS"}
                        <span class="admin-chip-progress">
                          <i class="bi bi-play-fill" aria-hidden="true"></i>
                          En curso
                        </span>
                      {/if}
                    </div>
                    <span class="admin-upcoming-sub">
                      {appointmentTreatment(appointment)} · Dr/a. {appointment.dentistName}
                    </span>
                    {#if conflict}
                      <span class="admin-upcoming-conflict">
                        {formatConflictMessage(conflict, appointment.date)}
                      </span>
                    {/if}
                  </div>
                  <div class="admin-upcoming-actions">
                    {#if appointment.status === "SCHEDULED"}
                      <button
                        type="button"
                        class="btn btn-outline-primary admin-btn-compact"
                        disabled={Boolean(conflict) || mutating}
                        aria-label={conflict
                          ? `Iniciar no disponible para ${target}: ya hay un turno en curso`
                          : `Iniciar turno de ${target}`}
                        on:click={() =>
                          updateStatus(appointment.id, "IN_PROGRESS")}
                      >
                        <i class="bi bi-play-fill" aria-hidden="true"></i>
                        Iniciar
                      </button>
                    {/if}
                    <button
                      type="button"
                      class={appointment.status === "IN_PROGRESS"
                        ? "btn admin-btn-active-action admin-btn-compact"
                        : "btn btn-ghost admin-btn-compact"}
                      disabled={mutating}
                      aria-label="Completar turno de {target}"
                      on:click={() => updateStatus(appointment.id, "COMPLETED")}
                    >
                      <i class="bi bi-check-lg" aria-hidden="true"></i>
                      Completar
                    </button>
                    <button
                      type="button"
                      class="btn btn-ghost-danger admin-btn-compact"
                      disabled={mutating}
                      aria-label="Cancelar turno de {target}"
                      on:click={() => requestCancel(appointment)}
                    >
                      Cancelar
                    </button>
                    <a
                      href="/appointments/edit/{appointment.id}"
                      class="btn btn-icon btn-ghost"
                      title="Editar turno"
                      aria-label="Editar turno de {target}"
                    >
                      <i class="bi bi-pencil" aria-hidden="true"></i>
                    </a>
                  </div>
                </li>
              {/each}
            </ul>
            <div class="admin-panel-foot">
              <span class="tabular">
                {upcomingAppointments.length}
                {upcomingAppointments.length === 1
                  ? "turno activo"
                  : "turnos activos"}
              </span>
              <a href="/appointments">
                Ver todos en Turnos
                <i class="bi bi-arrow-right" aria-hidden="true"></i>
              </a>
            </div>
          {:else}
            <div id="upcoming-appointments">
              <EmptyState
                title={hasActiveFilters
                  ? "Sin próximos turnos para este filtro"
                  : "Todavía no hay turnos próximos"}
                message={hasActiveFilters
                  ? "Limpiá los filtros para volver a ver toda la agenda."
                  : "Programá el primer turno para empezar la jornada."}
                level={3}
              />
              <div class="admin-state-actions">
                <a href="/appointments/add" class="btn btn-primary">
                  <i class="bi bi-plus-lg" aria-hidden="true"></i>
                  Programar turno
                </a>
              </div>
            </div>
          {/if}
        </section>

        <div class="admin-dash-aside">
          <section class="admin-sheet" aria-labelledby="chart-daily-h">
            <div class="admin-panel-head">
              <h2 id="chart-daily-h">{dailyLoadHeading}</h2>
              <span class="admin-panel-note">
                {dailyLoadCapped
                  ? "Primeros 14 días · sin cancelados"
                  : "Activos · sin cancelados"}
              </span>
            </div>
            {#if hasDailyData}
              <div class="admin-chart-box" id="dailyLoadChart">
                <div class="admin-bar-chart" aria-hidden="true">
                  {#each dailyItems as item (item.date)}
                    <div class="admin-bar-row">
                      <span
                        class="admin-bar-label"
                        class:is-today={item.isToday}
                      >
                        {item.label}
                      </span>
                      <span class="admin-bar-track">
                        <span
                          class="admin-bar-fill {item.barCls}"
                          class:is-nonzero={item.count > 0}
                          style="width: {item.pct}%"
                        ></span>
                      </span>
                      <span class="admin-bar-value">{item.count}</span>
                    </div>
                  {/each}
                </div>
                <div class="visually-hidden">
                  <table>
                    <caption>Carga activa de los próximos días hábiles</caption>
                    <thead>
                      <tr>
                        <th scope="col">Día</th>
                        <th scope="col">Turnos activos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {#each dailyItems as item (item.date)}
                        <tr>
                          <td>{item.label}</td>
                          <td>{item.count}</td>
                        </tr>
                      {/each}
                    </tbody>
                  </table>
                </div>
              </div>
            {:else}
              <div class="admin-chart-empty" id="dailyLoadChart-empty">
                <strong>{emptyContextTitle}</strong>
                <p>{emptyContextText}</p>
              </div>
            {/if}
          </section>

          {#if showBreakdowns}
            <section class="admin-sheet" aria-labelledby="chart-dentist-h">
              <div class="admin-panel-head">
                <h2 id="chart-dentist-h">Turnos por odontólogo</h2>
              </div>
              {#if hasDentistData}
                <div class="admin-chart-box" id="dentistChart">
                  <div class="admin-bar-chart" aria-hidden="true">
                    {#each dentistItems as item, index (`${item.dentistId ?? "other"}-${index}`)}
                      <div class="admin-bar-row">
                        <span class="admin-bar-label">{item.label}</span>
                        <span class="admin-bar-track">
                          <span
                            class="admin-bar-fill {item.barCls}"
                            class:is-nonzero={item.count > 0}
                            style="width: {item.pct}%"
                          ></span>
                        </span>
                        <span class="admin-bar-value">{item.count}</span>
                      </div>
                    {/each}
                  </div>
                  <div class="visually-hidden">
                    <table>
                      <caption>Turnos por odontólogo</caption>
                      <thead>
                        <tr>
                          <th scope="col">Odontólogo</th>
                          <th scope="col">Cantidad</th>
                        </tr>
                      </thead>
                      <tbody>
                        {#each dentistItems as item, index (`${item.dentistId ?? "other"}-${index}`)}
                          <tr>
                            <td>{item.label}</td>
                            <td>{item.count}</td>
                          </tr>
                        {/each}
                      </tbody>
                    </table>
                  </div>
                </div>
              {:else}
                <div class="admin-chart-empty" id="dentistChart-empty">
                  <strong>{emptyContextTitle}</strong>
                  <p>{emptyContextText}</p>
                </div>
              {/if}
            </section>

            <section class="admin-sheet" aria-labelledby="chart-status-h">
              <div class="admin-panel-head">
                <h2 id="chart-status-h">Turnos por estado</h2>
              </div>
              {#if hasStatusData}
                <div class="admin-chart-box" id="statusChart">
                  <div class="admin-bar-chart" aria-hidden="true">
                    {#each statusItems as item (item.status)}
                      <div class="admin-bar-row">
                        <span class="admin-bar-label">{item.label}</span>
                        <span class="admin-bar-track">
                          <span
                            class="admin-bar-fill {item.barCls}"
                            class:is-nonzero={item.count > 0}
                            style="width: {item.pct}%"
                          ></span>
                        </span>
                        <span class="admin-bar-value">{item.valueText}</span>
                      </div>
                    {/each}
                  </div>
                  <div class="visually-hidden">
                    <table>
                      <caption>Turnos por estado</caption>
                      <thead>
                        <tr>
                          <th scope="col">Estado</th>
                          <th scope="col">Cantidad</th>
                        </tr>
                      </thead>
                      <tbody>
                        {#each statusItems as item (item.status)}
                          <tr>
                            <td>{item.label}</td>
                            <td>{item.valueText}</td>
                          </tr>
                        {/each}
                      </tbody>
                    </table>
                  </div>
                </div>
              {:else}
                <div class="admin-chart-empty" id="statusChart-empty">
                  <strong>{emptyContextTitle}</strong>
                  <p>{emptyContextText}</p>
                </div>
              {/if}
            </section>
          {/if}
        </div>
      </div>
    {/if}
  </div>
</section>

<ConfirmDialog
  open={Boolean(pendingCancel)}
  busy={mutating}
  variant="danger"
  title="Cancelar turno"
  message={pendingCancel
    ? `¿Cancelar el turno de ${pendingCancel.patientName} (${appointmentRange(pendingCancel)}, ${appointmentTreatment(pendingCancel)})? Esta acción no se puede deshacer.`
    : ""}
  confirmLabel="Sí, cancelar"
  cancelLabel="Mantener turno"
  on:confirm={confirmCancel}
  on:cancel={() => (pendingCancel = null)}
/>
