<script>
  import ListPageHeader from "#lib/components/ListPageHeader.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";

  /** @type {import('./$types').PageData} */
  export let data;

  let searchQuery = "";

  $: filteredReceptionists = data.receptionists.filter(
    function (/** @type {any} */ person) {
      const search = searchQuery.toLowerCase();
      const fullName =
        `${person.firstName || ""} ${person.lastName || ""}`.toLowerCase();
      const email = (person.email || "").toLowerCase();
      return fullName.includes(search) || email.includes(search);
    },
  );
  $: hasNoAccounts = !data.error && data.receptionists.length === 0;
</script>

<svelte:head>
  <title>Recepción | Dental Clinic</title>
</svelte:head>

<div class="main-content">
  <div class="list-wrap">
    <div class="content-card">
      <ListPageHeader
        title="Cuentas de Recepción"
        bind:searchQuery
        searchLabel="Buscar recepcionista"
        searchPlaceholder="Nombre o email..."
        resultCount={data.error ? undefined : filteredReceptionists.length}
        addHref="/receptionists/add"
        addLabel="Agregar recepcionista"
        canAdd={!hasNoAccounts}
      />

      {#if data.error}
        <div
          class="alert alert-danger d-flex align-items-center justify-content-between flex-wrap gap-2"
          role="alert"
        >
          <span>{data.error}</span>
          <a href="/receptionists" class="btn btn-sm btn-outline-danger">
            Reintentar
          </a>
        </div>
      {:else if hasNoAccounts}
        <div class="text-center">
          <EmptyState
            title="Todavía no hay cuentas de recepción"
            message="Creá una cuenta para cada persona que atiende en recepción."
          />
          <a href="/receptionists/add" class="btn btn-add-primary">
            <i class="bi bi-plus-circle me-2" aria-hidden="true"></i>Agregar
            recepcionista
          </a>
        </div>
      {:else if filteredReceptionists.length > 0}
        <div class="table-container">
          <!-- svelte-ignore a11y-no-redundant-roles -->
          <!-- role is redundant on desktop but load-bearing below 768px, where
             display:block strips the implicit table roles. See tables.css. -->
          <table class="table table-striped table-hover mb-0" role="table">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Nombre Completo</th>
                <th scope="col">Email</th>
              </tr>
            </thead>
            <!-- svelte-ignore a11y-no-redundant-roles -->
            <tbody role="rowgroup">
              {#each filteredReceptionists as person, index (person.id)}
                <!-- svelte-ignore a11y-no-redundant-roles -->
                <tr role="row">
                  <td data-label="#" role="cell">{index + 1}</td>
                  <td data-label="Nombre Completo" role="cell"
                    >{person.firstName} {person.lastName}</td
                  >
                  <td data-label="Email" role="cell">{person.email}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <EmptyState
          title="No se encontraron recepcionistas"
          message="Modificá tu búsqueda para ver otras cuentas."
        />
      {/if}
    </div>
  </div>
</div>
