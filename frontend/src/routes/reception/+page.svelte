<script>
  import EmptyState from "#lib/components/EmptyState.svelte";

  /** @type {import('./$types').PageData} */
  export let data;
</script>

<svelte:head>
  <title>Inicio de recepción | Dental Clinic</title>
</svelte:head>

<div class="admin-page">
  <div class="admin-wrap">
    <div class="admin-page-head">
      <div class="admin-head-title">
        <h1>Hola, {data.user?.firstName}</h1>
        <p class="admin-head-meta">Recepción</p>
      </div>
      <div class="admin-head-actions">
        <a href="/reception/patients" class="btn auth-btn-primary">
          <i class="bi bi-search" aria-hidden="true"></i>Buscar un paciente
        </a>
      </div>
    </div>

    <div class="admin-sheet">
      <EmptyState
        title="La agenda del día todavía no está disponible"
        message="Por ahora podés buscar, identificar y registrar pacientes."
      />
    </div>
  </div>
</div>
