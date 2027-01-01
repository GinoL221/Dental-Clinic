<script>
  import { page } from "$app/state";
  import DeskAppointments from "#lib/components/DeskAppointments.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";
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
        </div>
      {/if}
    </div>

    <FrontDeskNote />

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
        <h2>
          {expired
            ? "La confirmación de identidad venció"
            : "Falta confirmar la identidad"}
        </h2>
        <p>
          Dura 30 minutos y vale solo para tu cuenta. Pedile al paciente su
          nombre, DNI y email.
        </p>
        <a href="/reception/patients/identify" class="btn auth-btn-primary">
          Confirmar identidad
        </a>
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

  p {
    max-width: 65ch;
    color: var(--ink-2);
  }
</style>
