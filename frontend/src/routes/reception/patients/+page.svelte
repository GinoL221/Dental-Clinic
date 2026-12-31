<script>
  import { onDestroy, tick } from "svelte";
  import { enhance } from "$app/forms";
  import { beforeNavigate } from "$app/navigation";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import FrontDeskNote from "#lib/components/FrontDeskNote.svelte";
  import { createFrontDeskEnhance } from "#lib/utils/frontDeskEnhance.js";

  /** @type {import('./$types').ActionData} */
  export let form = null;

  let pending = false;
  let lost = false;
  let visit = 0;
  beforeNavigate(() => {
    visit += 1;
    pending = false;
  });
  onDestroy(() => (visit += 1));

  /** @type {HTMLElement | undefined} */
  let outcome;

  const submitSearch = createFrontDeskEnhance({
    visit: () => visit,
    onStart: () => {
      pending = true;
      lost = false;
    },
    onDone: async (failed) => {
      lost = failed;
      pending = false;
      await tick();
      /** @type {HTMLElement | null | undefined} */ (
        outcome?.querySelector("[data-focus]")
      )?.focus();
    },
  });

  /**
   * The other search starts over: what was typed there may belong to someone
   * else, and reset() also drops its "invalid" marks.
   *
   * @param {Event} event
   */
  function clearOtherSearch(event) {
    const current = /** @type {HTMLFormElement} */ (event.currentTarget);
    for (const other of current.parentElement?.querySelectorAll("form") ?? []) {
      if (other === current) continue;
      other.reset();
      for (const input of other.querySelectorAll("input")) input.value = "";
    }
  }

  $: answer = pending || lost ? null : form;
  $: found = answer && "searched" in answer ? answer : null;
  $: problem = lost
    ? {
        invalid: false,
        error:
          "No pudimos hacer la búsqueda. Intentá de nuevo en unos segundos.",
      }
    : answer && "success" in answer
      ? answer
      : null;
  // Bound without a `?? ""` fallback: after server rendering, Svelte would take
  // the empty string as a change and overwrite what has been typed.
  $: typed = /** @type {Record<string, string>} */ (form?.oldData ?? {});
</script>

<svelte:head>
  <title>Pacientes | Dental Clinic</title>
</svelte:head>

<div class="admin-page">
  <div class="admin-wrap desk-wrap">
    <div class="admin-page-head">
      <div class="admin-head-title">
        <h1>Pacientes</h1>
        <p class="admin-head-meta">Buscá por DNI o por nombre y apellido</p>
      </div>
    </div>

    <FrontDeskNote />

    <search class="admin-sheet desk-search">
      <form
        method="POST"
        use:enhance={submitSearch}
        on:submit={clearOtherSearch}
      >
        <div class="desk-field">
          <label for="cardIdentity" class="form-label">DNI</label>
          <input
            id="cardIdentity"
            name="cardIdentity"
            class="form-control auth-input"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            value={typed.cardIdentity}
            required
          />
        </div>
        <button type="submit" class="btn auth-btn-primary" disabled={pending}>
          Buscar por DNI
        </button>
      </form>

      <form
        method="POST"
        use:enhance={submitSearch}
        on:submit={clearOtherSearch}
      >
        <div class="desk-field">
          <label for="firstName" class="form-label">Nombre</label>
          <input
            id="firstName"
            name="firstName"
            class="form-control auth-input"
            type="text"
            autocomplete="off"
            value={typed.firstName}
            required
          />
        </div>
        <div class="desk-field">
          <label for="lastName" class="form-label">Apellido</label>
          <input
            id="lastName"
            name="lastName"
            class="form-control auth-input"
            type="text"
            autocomplete="off"
            value={typed.lastName}
            required
          />
        </div>
        <button
          type="submit"
          class="btn btn-outline-primary"
          disabled={pending}
        >
          Buscar por nombre
        </button>
      </form>
    </search>

    <div class="desk-outcome" bind:this={outcome}>
      {#if pending}
        <p class="desk-status" role="status">Buscando…</p>
      {:else if problem}
        <div class="alert alert-danger" role="alert" tabindex="-1" data-focus>
          <!-- A throttled message already says it: no heading that repeats it. -->
          {#if !("throttled" in problem)}
            <strong
              >{"invalid" in problem && problem.invalid
                ? "Revisá la búsqueda"
                : "No se pudo buscar"}.</strong
            >
          {/if}
          {problem.error}
        </div>
      {:else if found && found.results.length === 0}
        <div class="admin-sheet text-center">
          <div class="desk-focus" tabindex="-1" data-focus>
            <EmptyState
              title="No encontramos pacientes"
              message="Revisá los datos con la persona. Si todavía no tiene ficha, podés registrarla."
            />
          </div>
          <a href="/reception/patients/add" class="btn auth-btn-primary">
            Registrar paciente
          </a>
        </div>
      {:else if found}
        <section class="admin-sheet" aria-labelledby="results-title">
          <h2 id="results-title" tabindex="-1" data-focus>Resultados</h2>
          {#if found.hasMore}
            <p class="desk-more">
              Hay más de 10 coincidencias. Buscá por DNI o escribí el nombre y
              apellido completos.
            </p>
          {/if}
          <ul class="desk-results">
            {#each found.results as patient (patient.id)}
              <li>
                <div class="desk-person">
                  <strong>{patient.firstName} {patient.lastName}</strong>
                  <span>DNI {patient.maskedCardIdentity}</span>
                  {#if patient.phoneMissing}
                    <span class="desk-missing">
                      <i class="bi bi-exclamation-triangle" aria-hidden="true"
                      ></i>
                      Falta el teléfono
                    </span>
                  {/if}
                </div>
                <a
                  href="/reception/patients/identify"
                  class="btn btn-outline-primary"
                  aria-label="Confirmar identidad de {patient.firstName} {patient.lastName}"
                >
                  Confirmar identidad
                </a>
              </li>
            {/each}
          </ul>
          <p class="desk-register">
            ¿No es ninguna de estas personas?
            <a href="/reception/patients/add" class="auth-link">
              Registrar un paciente nuevo
            </a>
          </p>
        </section>
      {/if}
    </div>
  </div>
</div>

<style>
  .desk-wrap {
    max-width: 52rem;
  }

  .desk-search {
    display: grid;
    gap: var(--s-5);
  }

  .desk-search form {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--s-3);
  }

  .desk-search form + form {
    border-top: var(--b-1) solid var(--line);
    padding-top: var(--s-5);
  }

  .desk-field {
    flex: 1 1 12rem;
    min-width: 0;
  }

  .desk-search .btn,
  .desk-results .btn,
  .desk-outcome .auth-btn-primary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 3.25rem;
  }

  .desk-search .btn {
    flex: 0 0 13rem;
  }

  .desk-outcome {
    margin-top: var(--s-4);
    scroll-margin-top: var(--header-h);
  }

  .desk-outcome [data-focus] {
    scroll-margin-top: calc(var(--header-h) + var(--s-4));
  }

  /* Focused by script so that it is announced; it is not a control. */
  .desk-outcome [data-focus]:focus {
    outline: none;
  }

  .desk-focus {
    margin-bottom: var(--s-3);
  }

  .desk-status {
    color: var(--ink-2);
  }

  h2 {
    font-size: var(--fs-5);
    font-weight: 800;
    color: var(--ink);
  }

  .desk-more {
    color: var(--warn);
    background-color: var(--warn-pale);
    border-radius: var(--r-2);
    padding: var(--s-3) var(--s-4);
  }

  .desk-results {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .desk-results li {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--s-3);
    padding-block: var(--s-4);
    border-bottom: var(--b-1) solid var(--line);
  }

  .desk-person {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--s-1) var(--s-3);
    min-width: 0;
    overflow-wrap: anywhere;
    color: var(--ink);
  }

  .desk-person strong {
    flex-basis: 100%;
    font-size: var(--fs-3);
  }

  .desk-missing {
    color: var(--warn);
    background-color: var(--warn-pale);
    border-radius: var(--r-pill);
    padding: 0 var(--s-3);
    font-size: var(--fs-1);
    font-weight: 700;
  }

  .desk-register {
    margin: var(--s-4) 0 0;
    color: var(--ink-2);
  }

  .desk-register a {
    display: inline-flex;
    align-items: center;
    min-height: var(--h-control);
  }

  @media (max-width: 40rem) {
    .desk-search .btn,
    .desk-results .btn {
      flex: 1 1 100%;
    }
  }
</style>
