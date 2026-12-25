<script>
  import { onMount, onDestroy } from "svelte";
  import { invalidateAll } from "$app/navigation";
  import { deserialize } from "$app/forms";
  import {
    loadUPlot,
    createMonthlyLineChart,
    createStatusChart,
    createDentistChart,
  } from "#lib/charts/dashboardCharts.js";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import ConfirmDialog from "#lib/components/ConfirmDialog.svelte";
  import { validTransitions } from "#lib/utils/statusMachine.js";
  import {
    formatLocalDate,
    getStatusLabel,
    getStatusClass,
    exportAppointmentsCsv,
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
  $: monthlyStats = snapshot?.monthlyStats || [];
  $: upcomingAppointments = snapshot?.upcomingAppointments || [];
  $: hasActiveFilters = Boolean(
    filters.from || filters.to || filters.dentistId,
  );
  $: monthlyChartSummary = monthlyStats.length
    ? `Turnos por mes: ${monthlyStats.map((/** @type {any} */ m) => `${m.monthName} ${m.appointmentCount}`).join(", ")}.`
    : "Turnos por mes: sin datos disponibles.";
  $: statusChartSummary = statusBreakdown.length
    ? `Turnos por estado: ${statusBreakdown.map((/** @type {any} */ s) => `${getStatusLabel(s.status)} ${s.count}`).join(", ")}.`
    : "Turnos por estado: sin datos disponibles.";
  $: dentistChartSummary = dentistBreakdown.length
    ? `Turnos por odontólogo: ${dentistBreakdown.map((/** @type {any} */ d) => `${d.dentistName} ${d.count}`).join(", ")}.`
    : "Turnos por odontólogo: sin datos disponibles.";

  /** @type {HTMLElement} */
  let chartContainer;
  /** @type {HTMLElement} */
  let statusChartContainer;
  /** @type {HTMLElement} */
  let dentistChartContainer;
  /** @type {any} */
  let chart;
  /** @type {any} */
  let statusChart;
  /** @type {any} */
  let dentistChart;
  /** @type {(() => void) | null} */
  let resizeHandler;
  /** @type {number | null} */
  let resizeRaf = null;
  let uPlotReady = false;
  let currentDateString = "";

  /** Loading flag for the dashboard's own client-side refetch flows
   *  (status change + manual refresh). Drives the skeleton rows and
   *  aria-busy on the upcoming-appointments list (design.md §6.1). */
  let loading = false;
  /** @type {string | null} */
  let statusError = null;
  /** @type {string | null} */
  let statusSuccess = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let successTimer = null;
  /** @type {{ id: any; patientName: string; status: string; label: string } | null} */
  let pendingStatusChange = null;

  /** @type {Record<string, string>} */
  const STATUS_ACTION_LABELS = {
    IN_PROGRESS: "Marcar en curso",
    COMPLETED: "Marcar completada",
    CANCELLED: "Cancelar turno",
  };

  /**
   * @param {string} status
   * @returns {string}
   */
  function statusActionLabel(status) {
    return STATUS_ACTION_LABELS[status] || getStatusLabel(status);
  }

  /**
   * Opens the confirmation dialog instead of mutating immediately
   * (design.md §6.1: own dialog, not the browser's).
   * @param {any} appointment
   * @param {string} status
   */
  function requestStatusChange(appointment, status) {
    pendingStatusChange = {
      id: appointment.id,
      patientName: appointment.patientName,
      status,
      label: statusActionLabel(status),
    };
  }

  async function confirmStatusChange() {
    const pending = pendingStatusChange;
    pendingStatusChange = null;
    if (!pending) return;
    await updateStatus(pending.id, pending.status);
  }

  /**
   * @param {string} message
   */
  function showSuccess(message) {
    statusSuccess = message;
    if (successTimer) clearTimeout(successTimer);
    // design.md §6.4: success feedback dismisses itself after 6 s.
    successTimer = setTimeout(() => {
      statusSuccess = null;
    }, 6000);
  }

  /**
   * @param {any} id
   * @param {string} newStatus
   */
  async function updateStatus(id, newStatus) {
    loading = true;
    statusError = null;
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
        return;
      }
      const result = await res.json().catch(() => null);
      if (result?.type === "redirect") {
        window.location.assign(
          result.location || "/login?redirectTo=%2Fdashboard",
        );
        return;
      }
      const actionData = result?.data
        ? /** @type {any} */ (deserialize(result.data))
        : {};
      if (
        result &&
        (result.type === "success" || result.type === "failure") &&
        actionData.success !== false &&
        result.type !== "failure"
      ) {
        showSuccess("Estado del turno actualizado");
        await invalidateAll();
      } else {
        // Graceful handling of a losing race (backend 409 on an invalid
        // transition): the action returns the backend's Spanish message.
        statusError =
          actionData.error || "Error al actualizar el estado del turno";
      }
    } catch {
      statusError =
        "No pudimos confirmar si el estado del turno se actualizó. Refrescá el dashboard para comprobarlo.";
    } finally {
      loading = false;
    }
  }

  async function handleRefresh() {
    if (loading) return;
    loading = true;
    try {
      await invalidateAll();
    } catch {
      statusError =
        "No pudimos actualizar los datos del dashboard. Intentá nuevamente.";
    } finally {
      loading = false;
    }
  }

  onMount(async () => {
    // Current date display
    const now = new Date();
    /** @type {Intl.DateTimeFormatOptions} */
    const options = {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    };
    currentDateString = now.toLocaleDateString("es-AR", options);

    try {
      await loadUPlot();
      ensureResizeHandler();
      uPlotReady = true;
    } catch {
      statusError =
        statusError ||
        "No pudimos cargar la librería de gráficos. Recargá la página para reintentar.";
    }
  });

  function ensureResizeHandler() {
    if (resizeHandler) return;
    resizeHandler = () => {
      if (resizeRaf !== null) {
        cancelAnimationFrame(resizeRaf);
      }
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = null;
        if (chart && chartContainer) {
          chart.setSize({
            width: chartContainer.clientWidth || 600,
            height: 350,
          });
        }
        if (statusChart && statusChartContainer) {
          statusChart.setSize({
            width: statusChartContainer.clientWidth || 600,
            height: 350,
          });
        }
        if (dentistChart && dentistChartContainer) {
          dentistChart.setSize({
            width: dentistChartContainer.clientWidth || 600,
            height: 350,
          });
        }
      });
    };
    window.addEventListener("resize", resizeHandler);
  }

  function renderMonthlyChart() {
    if (chart) {
      try {
        chart.destroy();
      } catch {
        /* ignore destroy errors */
      }
      chart = null;
    }
    if (chartContainer) {
      chart = createMonthlyLineChart(chartContainer, snapshot?.monthlyStats);
    }
  }

  function renderStatusChart() {
    if (statusChart) {
      try {
        statusChart.destroy();
      } catch {
        /* ignore destroy errors */
      }
      statusChart = null;
    }
    if (statusChartContainer) {
      statusChart = createStatusChart(
        statusChartContainer,
        statusBreakdown,
        getStatusLabel,
      );
    }
  }

  function renderDentistChart() {
    if (dentistChart) {
      try {
        dentistChart.destroy();
      } catch {
        /* ignore destroy errors */
      }
      dentistChart = null;
    }
    if (dentistChartContainer) {
      dentistChart = createDentistChart(
        dentistChartContainer,
        dentistBreakdown,
      );
    }
  }

  // Re-render every chart once uPlot is loaded and whenever the snapshot changes.
  $: if (uPlotReady && snapshot && chartContainer) renderMonthlyChart();
  $: if (uPlotReady && snapshot && statusChartContainer) renderStatusChart();
  $: if (uPlotReady && snapshot && dentistChartContainer) renderDentistChart();

  onDestroy(() => {
    if (successTimer) {
      clearTimeout(successTimer);
      successTimer = null;
    }
    if (resizeRaf !== null) {
      cancelAnimationFrame(resizeRaf);
      resizeRaf = null;
    }
    if (resizeHandler) {
      window.removeEventListener("resize", resizeHandler);
      resizeHandler = null;
    }
    [chart, statusChart, dentistChart].forEach(
      (/** @type {any} */ instance) => {
        if (instance) {
          try {
            instance.destroy();
          } catch {
            /* ignore destroy errors */
          }
        }
      },
    );
    chart = null;
    statusChart = null;
    dentistChart = null;
  });

  function exportCsv() {
    if (!exportAppointmentsCsv(snapshot?.upcomingAppointments || [])) {
      statusError = "No hay datos para exportar";
    }
  }
</script>

<svelte:head>
  <title>Dashboard | Dental Clinic</title>
  <link rel="stylesheet" href="/css/lib/uPlot.min.css" />
</svelte:head>

<div class="main-content dashboard-page">
  <div class="container">
    <!-- Encabezado del Dashboard -->
    <div class="dashboard-header mb-4">
      <div class="dashboard-header-row">
        <div>
          <h1 class="page-title mb-0">
            <i
              class="bi bi-speedometer2 dashboard-title-icon me-2"
              aria-hidden="true"
            ></i>Dashboard
          </h1>
          <div class="page-title-rule" aria-hidden="true"></div>
        </div>
        <div class="dashboard-header-meta">
          <small class="dashboard-date">
            <i class="bi bi-calendar3 me-1" aria-hidden="true"></i>
            <span>{currentDateString}</span>
          </small>
          <div class="dashboard-header-actions">
            <button
              type="button"
              on:click={handleRefresh}
              class="btn btn-sm btn-outline-primary"
              disabled={loading}
            >
              <i class="bi bi-arrow-repeat" aria-hidden="true"></i>
              {loading ? "Actualizando..." : "Refrescar"}
            </button>
            <button
              type="button"
              on:click={exportCsv}
              class="btn btn-sm btn-outline-primary"
            >
              <i class="bi bi-download" aria-hidden="true"></i>
              Exportar CSV
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Feedback del cambio de estado (design.md §6.4: alerta bajo el
         título; el éxito se descarta solo a los 6 s, el error persiste) -->
    {#if statusError}
      <div id="status-error" class="alert alert-danger mb-3" role="alert">
        <i class="bi bi-exclamation-triangle me-2" aria-hidden="true"></i>
        <span>{statusError}</span>
      </div>
    {/if}

    {#if data.partialWarning}
      <div class="alert alert-warning mb-3" role="status">
        <i class="bi bi-exclamation-circle me-2" aria-hidden="true"></i>
        <span>{data.partialWarning}</span>
      </div>
    {/if}
    {#if statusSuccess}
      <div class="alert alert-success mb-3" role="status">
        <i class="bi bi-check-circle me-2" aria-hidden="true"></i>
        <span>{statusSuccess}</span>
      </div>
    {/if}

    <!-- Error de validación de filtros -->
    {#if filterError}
      <div
        id="filter-error"
        class="alert dashboard-filter-alert mb-3"
        role="alert"
      >
        <i class="bi bi-exclamation-circle me-2" aria-hidden="true"></i>
        <span>{filterError}</span>
      </div>
    {/if}

    <!-- Barra de filtros -->
    <search aria-label="Filtrar métricas del dashboard">
      <form method="GET" id="dashboard-filters" class="filter-bar mb-4">
        <div class="filter-bar-field">
          <label for="filter-from" class="form-label">Desde</label>
          <input
            type="date"
            id="filter-from"
            name="from"
            class="form-control form-control-sm"
            value={filters.from ?? ""}
            aria-invalid={filterError ? "true" : "false"}
            aria-describedby={filterError ? "filter-error" : undefined}
          />
        </div>
        <div class="filter-bar-field">
          <label for="filter-to" class="form-label">Hasta</label>
          <input
            type="date"
            id="filter-to"
            name="to"
            class="form-control form-control-sm"
            value={filters.to ?? ""}
            aria-invalid={filterError ? "true" : "false"}
            aria-describedby={filterError ? "filter-error" : undefined}
          />
        </div>
        <div class="filter-bar-field">
          <label for="filter-dentist" class="form-label">Odontólogo</label>
          <select
            id="filter-dentist"
            name="dentistId"
            class="form-select form-select-sm"
            aria-invalid={filterError ? "true" : "false"}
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
        <div class="filter-bar-actions">
          <button
            type="submit"
            id="apply-filters"
            class="btn btn-sm btn-primary"
          >
            Filtrar
          </button>
          <a href="/dashboard" class="btn btn-sm btn-outline-primary">Limpiar</a
          >
        </div>
        {#if hasActiveFilters}
          <span class="dashboard-filter-active" role="status">
            <i class="bi bi-funnel-fill me-1" aria-hidden="true"></i>
            Filtros activos
          </span>
        {/if}
      </form>
    </search>

    <!-- Tarjetas de Estadísticas -->
    <h2 class="visually-hidden">Resumen de métricas</h2>
    <div class="row mb-4" id="stats-cards">
      <div class="col-lg-3 col-md-6 mb-4">
        <div class="card stat-card stat-card-total">
          <div class="card-body d-flex align-items-center">
            <div class="flex-grow-1">
              <p class="stat-card-value h4 mb-0">
                {snapshot.totalAppointments || 0}
              </p>
              <p class="mb-0">Total turnos</p>
            </div>
            <div class="ms-3">
              <i
                class="bi bi-calendar-check fs-1 stat-card-icon"
                aria-hidden="true"
              ></i>
            </div>
          </div>
        </div>
      </div>

      <div class="col-lg-3 col-md-6 mb-4">
        <div class="card stat-card stat-card-dentists">
          <div class="card-body d-flex align-items-center">
            <div class="flex-grow-1">
              <p class="stat-card-value h4 mb-0">
                {snapshot.totalDentists || 0}
              </p>
              <p class="mb-0">Odontólogos</p>
            </div>
            <div class="ms-3">
              <i
                class="bi bi-person-badge fs-1 stat-card-icon"
                aria-hidden="true"
              ></i>
            </div>
          </div>
        </div>
      </div>

      <div class="col-lg-3 col-md-6 mb-4">
        <div class="card stat-card stat-card-patients">
          <div class="card-body d-flex align-items-center">
            <div class="flex-grow-1">
              <p class="stat-card-value h4 mb-0">
                {snapshot.totalPatients || 0}
              </p>
              <p class="mb-0">Pacientes</p>
            </div>
            <div class="ms-3">
              <i class="bi bi-people fs-1 stat-card-icon" aria-hidden="true"
              ></i>
            </div>
          </div>
        </div>
      </div>

      <div class="col-lg-3 col-md-6 mb-4">
        <div class="card stat-card stat-card-today">
          <div class="card-body d-flex align-items-center">
            <div class="flex-grow-1">
              <p class="stat-card-value h4 mb-0">
                {snapshot.todayAppointments || 0}
              </p>
              <p class="mb-0">Turnos hoy</p>
            </div>
            <div class="ms-3">
              <i
                class="bi bi-calendar-event fs-1 stat-card-icon"
                aria-hidden="true"
              ></i>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Sección de Gráficos y Próximos Turnos -->
    <div class="row">
      <!-- Gráfico de Turnos por Mes -->
      <div class="col-lg-8 mb-4">
        <div class="card dashboard-card">
          <div class="card-header dashboard-card-header">
            <h2 class="card-title mb-0">
              <i
                class="bi bi-bar-chart-line dashboard-icon-info me-2"
                aria-hidden="true"
              ></i>
              Turnos por mes
            </h2>
          </div>
          <div class="card-body">
            <div
              bind:this={chartContainer}
              id="appointmentsChart"
              class="chart-container"
              role="img"
              aria-label={monthlyChartSummary}
            ></div>
            {#if monthlyStats.length > 0}
              <table class="visually-hidden">
                <caption>Turnos por mes</caption>
                <thead>
                  <tr>
                    <th scope="col">Mes</th>
                    <th scope="col">Cantidad de turnos</th>
                  </tr>
                </thead>
                <tbody>
                  {#each monthlyStats as item (item.monthName)}
                    <tr>
                      <td>{item.monthName}</td>
                      <td>{item.appointmentCount}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            {/if}
          </div>
        </div>
      </div>

      <!-- Próximos Turnos -->
      <div class="col-lg-4 mb-4">
        <div class="card dashboard-card">
          <div
            class="card-header dashboard-card-header d-flex justify-content-between align-items-center gap-2"
          >
            <h2 class="card-title mb-0">
              <i
                class="bi bi-clock dashboard-icon-primary me-2"
                aria-hidden="true"
              ></i>
              Próximos turnos
            </h2>
            {#if upcomingAppointments.length > 0}
              <span class="badge status-neutral upcoming-count">
                {upcomingAppointments.length}
              </span>
            {/if}
          </div>
          <div class="card-body p-0">
            <div
              id="upcoming-appointments"
              class="upcoming-list"
              aria-busy={loading ? "true" : "false"}
            >
              {#if loading}
                <!-- Skeleton rows (design.md §6.1 «cargando (esqueleto de
                     filas)») while a client-side refetch runs -->
                {#each [0, 1, 2] as row (row)}
                  <div class="skeleton-row" aria-hidden="true">
                    <div class="skeleton-line skeleton-line-name"></div>
                    <div class="skeleton-line skeleton-line-meta"></div>
                    <div class="skeleton-line skeleton-line-chip"></div>
                  </div>
                {/each}
              {:else if snapshot.upcomingAppointments && snapshot.upcomingAppointments.length > 0}
                {#each snapshot.upcomingAppointments as appointment (appointment.id)}
                  <div class="appointment-item" data-id={appointment.id}>
                    <div class="appointment-info">
                      <h3 class="appointment-patient mb-1">
                        {appointment.patientName}
                      </h3>
                      <small class="appointment-dentist"
                        >Dr/a. {appointment.dentistName}</small
                      >
                      <div class="appointment-chips mt-1">
                        <span class="badge dashboard-chip-time">
                          <i class="bi bi-clock me-1" aria-hidden="true"
                          ></i>{appointment.time}
                        </span>
                        <span class="badge dashboard-chip-date">
                          <i class="bi bi-calendar3 me-1" aria-hidden="true"
                          ></i>{formatLocalDate(appointment.date)}
                        </span>
                        <span
                          class="badge {getStatusClass(
                            appointment.status,
                          )} appointment-status"
                        >
                          {getStatusLabel(appointment.status)}
                        </span>
                      </div>
                    </div>
                    <div class="appointment-actions">
                      <a
                        href="/appointments/edit/{appointment.id}"
                        class="btn btn-sm btn-outline-primary"
                        aria-label="Editar turno de {appointment.patientName}"
                      >
                        <i class="bi bi-pencil" aria-hidden="true"></i>
                      </a>
                      {#if validTransitions(appointment.status).length > 0}
                        <div class="dropdown appointment-status-dropdown">
                          <button
                            class="btn btn-sm btn-outline-primary dropdown-toggle appointment-status-btn"
                            type="button"
                            data-bs-toggle="dropdown"
                            aria-expanded="false"
                          >
                            Estado
                          </button>
                          <ul class="dropdown-menu dropdown-menu-end">
                            {#each validTransitions(appointment.status) as option (option)}
                              <li>
                                <button
                                  type="button"
                                  class="dropdown-item change-status {option ===
                                  'CANCELLED'
                                    ? 'change-status-cancel'
                                    : ''}"
                                  on:click={() =>
                                    requestStatusChange(appointment, option)}
                                  >{statusActionLabel(option)}</button
                                >
                              </li>
                            {/each}
                          </ul>
                        </div>
                      {/if}
                    </div>
                  </div>
                {/each}
              {:else}
                <EmptyState
                  title="No hay turnos próximos"
                  message="Los turnos programados aparecerán aquí."
                  icon="bi-calendar-x"
                  level={3}
                />
              {/if}
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Desgloses: por estado y por odontólogo -->
    <div class="row chart-grid">
      <div class="col-lg-6 mb-4">
        <div class="card dashboard-card">
          <div class="card-header dashboard-card-header">
            <h2 class="card-title mb-0">
              <i
                class="bi bi-pie-chart dashboard-icon-info me-2"
                aria-hidden="true"
              ></i>
              Turnos por estado
            </h2>
          </div>
          <div class="card-body position-relative">
            <div
              bind:this={statusChartContainer}
              id="statusChart"
              class="chart-container {statusBreakdown.length ? '' : 'd-none'}"
              role="img"
              aria-label={statusChartSummary}
            ></div>
            {#if statusBreakdown.length > 0}
              <table class="visually-hidden">
                <caption>Turnos por estado</caption>
                <thead>
                  <tr>
                    <th scope="col">Estado</th>
                    <th scope="col">Cantidad de turnos</th>
                  </tr>
                </thead>
                <tbody>
                  {#each statusBreakdown as item (item.status)}
                    <tr>
                      <td>{getStatusLabel(item.status)}</td>
                      <td>{item.count}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            {/if}
            {#if !statusBreakdown.length}
              <div class="chart-empty" id="statusChart-empty">
                <i
                  class="bi bi-bar-chart chart-empty-icon mb-2"
                  aria-hidden="true"
                ></i>
                <p class="chart-empty-text mb-0" role="status">
                  No hay datos para mostrar
                </p>
              </div>
            {/if}
          </div>
        </div>
      </div>

      <div class="col-lg-6 mb-4">
        <div class="card dashboard-card">
          <div class="card-header dashboard-card-header">
            <h2 class="card-title mb-0">
              <i
                class="bi bi-person-badge dashboard-icon-success me-2"
                aria-hidden="true"
              ></i>
              Turnos por odontólogo
            </h2>
          </div>
          <div class="card-body position-relative">
            <div
              bind:this={dentistChartContainer}
              id="dentistChart"
              class="chart-container {dentistBreakdown.length ? '' : 'd-none'}"
              role="img"
              aria-label={dentistChartSummary}
            ></div>
            {#if dentistBreakdown.length > 0}
              <table class="visually-hidden">
                <caption>Turnos por odontólogo</caption>
                <thead>
                  <tr>
                    <th scope="col">Odontólogo</th>
                    <th scope="col">Cantidad de turnos</th>
                  </tr>
                </thead>
                <tbody>
                  {#each dentistBreakdown as item (item.dentistName)}
                    <tr>
                      <td>{item.dentistName}</td>
                      <td>{item.count}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            {/if}
            {#if !dentistBreakdown.length}
              <div class="chart-empty" id="dentistChart-empty">
                <i
                  class="bi bi-bar-chart chart-empty-icon mb-2"
                  aria-hidden="true"
                ></i>
                <p class="chart-empty-text mb-0" role="status">
                  No hay datos para mostrar
                </p>
              </div>
            {/if}
          </div>
        </div>
      </div>
    </div>

    <!-- Mensaje de Error -->
    {#if errorMsg}
      <div id="error-message" class="alert alert-danger" role="alert">
        <i class="bi bi-exclamation-triangle me-2" aria-hidden="true"></i>
        <span>{errorMsg}</span>
      </div>
    {/if}
  </div>
</div>

<ConfirmDialog
  open={!!pendingStatusChange}
  busy={loading}
  variant={pendingStatusChange?.status === "CANCELLED" ? "danger" : "primary"}
  title={pendingStatusChange?.status === "CANCELLED"
    ? "Cancelar turno"
    : "Cambiar estado del turno"}
  message={pendingStatusChange
    ? pendingStatusChange.status === "CANCELLED"
      ? `¿Cancelar el turno de ${pendingStatusChange.patientName}? Esta acción no se puede deshacer.`
      : `¿Cambiar el estado del turno de ${pendingStatusChange.patientName} a «${getStatusLabel(pendingStatusChange.status)}»?`
    : ""}
  confirmLabel={pendingStatusChange?.status === "CANCELLED"
    ? "Sí, cancelar"
    : "Confirmar"}
  cancelLabel="Cancelar"
  on:confirm={confirmStatusChange}
  on:cancel={() => (pendingStatusChange = null)}
/>
