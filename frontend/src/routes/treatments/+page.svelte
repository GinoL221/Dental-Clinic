<script>
  import EmptyState from "#lib/components/EmptyState.svelte";
  import { dentistName, formatDurations } from "#lib/utils/treatments.js";

  /** @type {import('./$types').PageData} */
  export let data;

  /** The list arrives ordered by specialty and name. */
  $: groups = data.treatments.reduce(
    (/** @type {any[]} */ all, /** @type {any} */ treatment) => {
      const last = all.at(-1);
      if (last?.id === treatment.specialty.id) last.items.push(treatment);
      else all.push({ ...treatment.specialty, items: [treatment] });
      return all;
    },
    [],
  );
</script>

<svelte:head>
  <title>Prestaciones | Dental Clinic</title>
</svelte:head>

<div class="admin-page">
  <div class="admin-wrap">
    <div class="admin-page-head">
      <div class="admin-head-title">
        <h1>Prestaciones</h1>
        <p class="admin-head-meta">
          Qué ofrece la clínica, cuánto dura y quién la realiza.
        </p>
      </div>
      {#if groups.length > 0}
        <div class="admin-head-actions">
          <a href="/treatments/add" class="btn btn-add-primary">
            <i class="bi bi-plus-circle" aria-hidden="true"></i>Agregar
            prestación
          </a>
        </div>
      {/if}
    </div>

    {#if groups.length === 0}
      <div class="admin-sheet text-center">
        <EmptyState
          title="Todavía no hay prestaciones"
          message="Cargá lo que ofrece la clínica: nombre, especialidad, duración y qué odontólogos lo realizan."
        />
        <a href="/treatments/add" class="btn btn-add-primary">
          <i class="bi bi-plus-circle me-2" aria-hidden="true"></i>Agregar
          prestación
        </a>
      </div>
    {:else}
      {#each groups as group (group.id)}
        <section
          class="admin-catalogue-group"
          aria-labelledby="specialty-{group.id}"
        >
          <h2 id="specialty-{group.id}">{group.name}</h2>
          <div class="table-container">
            <!-- svelte-ignore a11y_no_redundant_roles -->
            <!-- role is redundant on desktop but load-bearing below 768px, where
               display:block strips the implicit table roles. See tables.css. -->
            <table
              class="table table-hover mb-0 admin-catalogue-table"
              role="table"
              aria-labelledby="specialty-{group.id}"
            >
              <thead>
                <tr>
                  <th scope="col">Prestación</th>
                  <th scope="col">Duración</th>
                  <th scope="col">Reserva</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Odontólogos habilitados</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <!-- svelte-ignore a11y_no_redundant_roles -->
              <tbody role="rowgroup">
                {#each group.items as treatment (treatment.id)}
                  <!-- svelte-ignore a11y_no_redundant_roles -->
                  <tr role="row">
                    <td data-label="Prestación" role="cell">{treatment.name}</td
                    >
                    <td data-label="Duración" role="cell"
                      >{formatDurations(treatment.durations)}</td
                    >
                    <td data-label="Reserva" role="cell"
                      >{treatment.directBooking
                        ? "Reserva directa"
                        : "Con indicación del odontólogo"}</td
                    >
                    <td data-label="Estado" role="cell">
                      {#if treatment.active}
                        Activa
                      {:else}
                        <span class="badge status-neutral">Desactivada</span>
                      {/if}
                    </td>
                    <td data-label="Odontólogos habilitados" role="cell">
                      {#if treatment.dentists.length > 0}
                        {treatment.dentists.map(dentistName).join(", ")}
                      {:else}
                        <span class="admin-catalogue-nobody">
                          <i
                            class="bi bi-exclamation-triangle"
                            aria-hidden="true"
                          ></i>
                          Sin odontólogos habilitados: nadie puede reservarla
                        </span>
                      {/if}
                    </td>
                    <td data-label="Acciones" role="cell">
                      <a
                        href="/treatments/edit/{treatment.id}"
                        class="btn btn-outline-primary btn-row-text"
                        aria-label="Editar {treatment.name} de {group.name}"
                        >Editar</a
                      >
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </section>
      {/each}
    {/if}
  </div>
</div>
