<script>
  import { page } from "$app/state";
  import DeskAppointments from "#lib/components/DeskAppointments.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import IdentityNeeded from "#lib/components/IdentityNeeded.svelte";
  import FrontDeskNote from "#lib/components/FrontDeskNote.svelte";
  import {
    appointmentRange,
    appointmentTreatment,
  } from "#lib/utils/booking.js";
  import {
    formatClinicDateLong,
    formatDentistDisplayName,
  } from "#lib/utils/clinicClock.js";
  import { watchDeadline } from "#lib/utils/deadline.js";

  /** @type {{ data: import('./$types').PageData }} */
  let { data } = $props();

  let expired = $state(false);
  const shown = $derived(data.outcome === "shown" && !expired ? data : null);

  $effect(() => {
    const current = data;
    expired = false;
    if (current.outcome !== "shown") return;
    return watchDeadline(current.secondsLeft * 1000, () => (expired = true));
  });

  const rows = $derived(
    (shown?.appointments ?? []).map((/** @type {any} */ item) => ({
      id: item.id,
      day: formatClinicDateLong(item.date),
      range: appointmentRange(item),
      title: appointmentTreatment(item),
      detail: `Con ${formatDentistDisplayName({
        firstName: item.dentistFirstName,
        lastName: item.dentistLastName,
      })}`,
    })),
  );

  // Announced only when the stored list has it.
  const booked = $derived(
    rows.find(
      (/** @type {any} */ row) =>
        String(row.id) === page.url.searchParams.get("booked"),
    ),
  );
  /** @type {HTMLElement | undefined} */
  let bookedEl = $state();
  $effect(() => bookedEl?.focus());
</script>

<svelte:head>
  <title>Próximos turnos del paciente | Dental Clinic</title>
</svelte:head>

<div class="admin-page">
  <div class="admin-wrap">
    <div class="admin-page-head">
      <div class="admin-head-title">
        <h1>{shown ? shown.patient.name : "Próximos turnos"}</h1>
        {#if shown}
          <p class="admin-head-meta">
            DNI {shown.patient.maskedCardIdentity}. Identidad confirmada hasta
            las {shown.identifiedUntil}.
          </p>
        {/if}
      </div>
      {#if shown}
        <div class="admin-head-actions">
          <a
            href="/reception/patients/identify"
            class="btn btn-outline-primary"
          >
            Confirmar a otra persona
          </a>
          <a
            href="/reception/patients/{shown.id}/book"
            class="btn auth-btn-primary"
            data-sveltekit-preload-data="off"
          >
            Reservar turno
          </a>
        </div>
      {/if}
    </div>

    <FrontDeskNote />

    {#if booked}
      <div
        class="alert alert-success"
        role="status"
        tabindex="-1"
        bind:this={bookedEl}
      >
        Turno reservado: {booked.day}, {booked.range}. {booked.title}, {booked.detail
          .charAt(0)
          .toLowerCase()}{booked.detail.slice(1)}.
      </div>
    {/if}

    <div class="admin-sheet" aria-live="polite">
      {#if shown}
        {#if rows.length > 0}
          <h2>Próximos turnos</h2>
          <DeskAppointments {rows} withDay />
        {:else}
          <EmptyState
            title="No tiene próximos turnos"
            message="Acá se ven solo los turnos programados que todavía no empezaron."
          />
        {/if}
      {:else if data.outcome === "failed"}
        <div class="alert alert-danger" role="alert">
          No pudimos cargar los turnos. Intentá de nuevo en unos segundos.
        </div>
        <a href={page.url.pathname} class="btn btn-outline-primary">
          Reintentar
        </a>
      {:else}
        <IdentityNeeded {expired} />
      {/if}
    </div>
  </div>
</div>

<style>
  h2 {
    margin: 0 0 var(--s-2);
    color: var(--ink);
    font-size: var(--fs-4);
    font-weight: 800;
  }
</style>
