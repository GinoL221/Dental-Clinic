<script>
  import { onDestroy, tick } from "svelte";
  import { enhance } from "$app/forms";
  import { beforeNavigate } from "$app/navigation";
  import FormCard from "#lib/components/FormCard.svelte";
  import FrontDeskNote from "#lib/components/FrontDeskNote.svelte";
  import { createFrontDeskEnhance } from "#lib/utils/frontDeskEnhance.js";
  import { fieldErrorFor } from "#lib/utils/formatters.js";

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

  /** @type {HTMLElement | null} */
  let errorBanner = null;
  /** @type {HTMLElement | undefined} */
  let confirmedHeading;

  const submit = createFrontDeskEnhance({
    visit: () => visit,
    onStart: () => {
      pending = true;
      lost = false;
    },
    onDone: async (failed) => {
      lost = failed;
      pending = false;
      await tick();
      (confirmedHeading ?? errorBanner)?.focus();
    },
  });

  async function restart() {
    form = null;
    await tick();
    document.getElementById("firstName")?.focus();
  }

  $: identified = form && "identified" in form ? form.patient : null;
  // A lost response leaves the previous attempt's answer behind: not shown again.
  $: problem = !pending && !lost && form && "success" in form ? form : null;
  $: fieldErrors =
    problem && "fieldErrors" in problem ? problem.fieldErrors : undefined;
  $: message = lost
    ? "No pudimos verificar la identidad. Intentá de nuevo en unos segundos."
    : problem && "error" in problem
      ? problem.error +
        ("mismatch" in problem
          ? ". Volvé a preguntar los datos o derivá a administración."
          : "")
      : undefined;
  // Bound without a `?? ""` fallback: after server rendering, Svelte would take
  // the empty string as a change and overwrite what has been typed.
  $: typed = /** @type {Record<string, string>} */ (
    (form && "oldData" in form && form.oldData) || {}
  );

  /** @type {{ name: string; label: string; mode: "text" | "numeric" | "email" }[]} */
  const FIELDS = [
    { name: "firstName", label: "Nombre", mode: "text" },
    { name: "lastName", label: "Apellido", mode: "text" },
    { name: "cardIdentity", label: "DNI completo", mode: "numeric" },
    { name: "email", label: "Email registrado", mode: "email" },
  ];
</script>

<svelte:head>
  <title>Confirmar identidad | Dental Clinic</title>
</svelte:head>

<FormCard
  title="Confirmar identidad"
  subtitle={identified ? "" : "Pedile los cuatro datos a quien llama"}
  error={message}
  {fieldErrors}
  bind:errorBannerEl={errorBanner}
>
  <FrontDeskNote />

  {#if identified}
    <h2 tabindex="-1" bind:this={confirmedHeading}>Identidad confirmada</h2>
    <dl class="identity">
      <dt>Paciente</dt>
      <dd>{identified.firstName} {identified.lastName}</dd>
      <dt>DNI</dt>
      <dd>{identified.maskedCardIdentity}</dd>
      <dt>Teléfono</dt>
      <dd>
        {#if identified.phone}
          {identified.phone}
        {:else}
          <span class="identity-missing">Falta el teléfono.</span>
          Lo tiene que cargar el paciente o administración.
        {/if}
      </dd>
    </dl>
    <div class="auth-actions">
      <button type="button" class="btn btn-outline-primary" on:click={restart}>
        Confirmar a otra persona
      </button>
      <!-- Never loaded ahead: an early answer could outlive the identification. -->
      <a
        href="/reception/patients/{identified.id}"
        data-sveltekit-preload-data="off"
        class="btn auth-btn-primary"
      >
        Ver próximos turnos
      </a>
    </div>
  {:else}
    <form method="POST" class="auth-form" use:enhance={submit}>
      <p class="auth-required-legend">Todos los campos son obligatorios.</p>
      {#each FIELDS as field (field.name)}
        {@const invalid = fieldErrorFor(fieldErrors, field.name)}
        <div class="mb-3">
          <label for={field.name} class="form-label">{field.label}</label>
          <input
            id={field.name}
            name={field.name}
            class="form-control auth-input"
            class:is-invalid={Boolean(invalid)}
            type="text"
            inputmode={field.mode}
            autocomplete="off"
            autocapitalize={field.mode === "email" ? "none" : undefined}
            spellcheck="false"
            maxlength="255"
            value={typed[field.name]}
            aria-invalid={invalid ? "true" : undefined}
            aria-describedby={invalid ? `${field.name}-error` : undefined}
            required
          />
          {#if invalid}
            <p id="{field.name}-error" class="field-error">{invalid}</p>
          {/if}
        </div>
      {/each}
      <div class="auth-actions">
        <a href="/reception/patients" class="btn btn-outline-primary">
          Volver a la búsqueda
        </a>
        <button type="submit" class="btn auth-btn-primary" disabled={pending}>
          {pending ? "Verificando..." : "Confirmar identidad"}
        </button>
      </div>
    </form>
  {/if}
</FormCard>

<style>
  h2 {
    font-size: var(--fs-5);
    font-weight: 800;
    color: var(--ink);
  }

  .identity {
    display: grid;
    gap: var(--s-1);
    margin: var(--s-4) 0;
    color: var(--ink);
    overflow-wrap: anywhere;
  }

  .identity dt {
    color: var(--ink-2);
    font-size: var(--fs-1);
    font-weight: 400;
  }

  .identity dd {
    margin: 0 0 var(--s-3);
    font-size: var(--fs-3);
    font-weight: 700;
  }

  .identity-missing {
    color: var(--warn);
  }

  /* Focused by script so that it is announced; it is not a control. */
  h2[tabindex="-1"]:focus-visible {
    outline: none;
  }
</style>
