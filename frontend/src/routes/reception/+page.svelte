<script>
  import DeskAppointments from "#lib/components/DeskAppointments.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import {
    appointmentRange,
    appointmentTreatment,
  } from "#lib/utils/booking.js";
  import {
    addClinicDays,
    formatClinicDateLong,
    formatDentistDisplayName,
    isClinicWeekend,
    nextClinicWeekdayAfter,
  } from "#lib/utils/clinicClock.js";

  /** @type {{ data: import('./$types').PageData }} */
  let { data } = $props();

  /** @param {string} iso */
  function weekdayBefore(iso) {
    let day = addClinicDays(iso, -1);
    while (isClinicWeekend(day)) day = addClinicDays(day, -1);
    return day;
  }

  /** @param {string} iso */
  const hrefFor = (iso) =>
    iso <= data.today ? "/reception" : `/reception?date=${iso}`;

  const isToday = $derived(data.date === data.today);
  const previous = $derived(weekdayBefore(data.date));
  const next = $derived(nextClinicWeekdayAfter(data.date));
  const rows = $derived(
    (data.appointments ?? []).map((/** @type {any} */ item) => ({
      id: item.id,
      range: appointmentRange(item),
      title:
        `${item.patientFirstName ?? ""} ${item.patientLastName ?? ""}`.trim() ||
        "Paciente sin nombre",
      detail: `${appointmentTreatment(item)} con ${formatDentistDisplayName({
        firstName: item.dentistFirstName,
        lastName: item.dentistLastName,
      })}`,
      status: item.status,
    })),
  );
</script>

<svelte:head>
  <title>Agenda de recepción | Dental Clinic</title>
</svelte:head>

<div class="admin-page">
  <div class="admin-wrap">
    <div class="admin-page-head">
      <div class="admin-head-title">
        <h1>{isToday ? "Agenda de hoy" : "Agenda"}</h1>
        <p class="admin-head-meta">
          {formatClinicDateLong(data.date)} de {data.date.slice(0, 4)}
        </p>
      </div>
      <div class="admin-head-actions">
        <a href="/reception/patients" class="btn auth-btn-primary">
          <i class="bi bi-search" aria-hidden="true"></i>Buscar un paciente
        </a>
      </div>
    </div>

    <div class="day-bar">
      <nav aria-label="Cambiar de día">
        {#if !isToday && previous > data.today}
          <a href={hrefFor(previous)} class="btn btn-outline-primary">
            <i class="bi bi-chevron-left" aria-hidden="true"></i>
            {formatClinicDateLong(previous)}
          </a>
        {/if}
        {#if !isToday}
          <a href="/reception" class="btn btn-outline-primary">Hoy</a>
        {/if}
        <a href={hrefFor(next)} class="btn btn-outline-primary">
          {formatClinicDateLong(next)}
          <i class="bi bi-chevron-right" aria-hidden="true"></i>
        </a>
      </nav>
      <form method="GET" action="/reception">
        <label for="date">Otro día</label>
        {#key data.date}
          <input
            id="date"
            name="date"
            type="date"
            class="form-control auth-input"
            min={data.today}
            value={data.date}
            required
          />
        {/key}
        <button type="submit" class="btn btn-outline-primary">Ver</button>
      </form>
    </div>

    <section class="admin-sheet" aria-label="Turnos del día">
      {#if data.appointments === null}
        <div class="alert alert-danger" role="alert">
          No pudimos cargar la agenda. Puede haber turnos que no se ven.
        </div>
        <a href={hrefFor(data.date)} class="btn btn-outline-primary">
          Reintentar
        </a>
      {:else if rows.length > 0}
        <DeskAppointments {rows} />
      {:else if isClinicWeekend(data.date)}
        <EmptyState
          title="La clínica no atiende este día"
          message="Los turnos se dan de lunes a viernes."
        />
      {:else}
        <EmptyState
          title="No hay turnos para este día"
          message="Los turnos cancelados no se muestran."
        />
      {/if}
    </section>
  </div>
</div>

<style>
  .day-bar,
  .day-bar nav,
  .day-bar form {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s-2);
  }

  .day-bar {
    justify-content: space-between;
    gap: var(--s-3) var(--s-5);
    margin-bottom: var(--s-4);
  }

  .day-bar .btn {
    display: inline-flex;
    align-items: center;
    gap: var(--s-2);
  }

  .day-bar label {
    color: var(--ink);
    font-size: var(--fs-1);
    font-weight: 600;
  }

  .day-bar input {
    width: auto;
    min-width: 0;
  }

  @media (max-width: 30rem) {
    .day-bar form {
      flex: 1 1 100%;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .day-bar label {
      grid-column: 1 / -1;
    }

    .day-bar input {
      width: 100%;
    }
  }
</style>
