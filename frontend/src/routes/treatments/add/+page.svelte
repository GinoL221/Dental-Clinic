<script>
  import { tick } from "svelte";
  import { enhance } from "$app/forms";
  import FormCard from "#lib/components/FormCard.svelte";
  import TreatmentFields from "#lib/components/TreatmentFields.svelte";
  import { createKeepingEnhance } from "#lib/utils/keepingEnhance.js";
  import { fieldErrorFor } from "#lib/utils/formatters.js";

  /** @type {import('./$types').PageData} */
  export let data;
  /** @type {import('./$types').ActionData} */
  export let form = null;

  let isSubmitting = false;
  let lost = false;
  // From sending until the answer: earlier messages no longer apply.
  let stale = false;
  /** @type {HTMLElement | null} */
  let banner = null;

  const handleEnhance = createKeepingEnhance({
    onStart: () => {
      isSubmitting = true;
      lost = false;
      stale = true;
    },
    onDone: async (wasLost) => {
      isSubmitting = false;
      lost = wasLost;
      stale = wasLost;
      await tick();
      banner?.focus();
    },
  });

  const EMPTY = { name: "", durations: [], directBooking: false };
  $: typed = form?.oldData;
  let specialtyId = "";
  $: if (typed) specialtyId = typed.specialtyId;
  $: fieldErrors = stale ? undefined : form?.fieldErrors;
  $: specialtyError = fieldErrorFor(fieldErrors, "specialtyId");
</script>

<svelte:head>
  <title>Agregar prestación | Dental Clinic</title>
</svelte:head>

<FormCard
  title="Agregar prestación"
  subtitle="Se crea activa. Después habilitás a quienes la realizan."
  error={lost
    ? "No pudimos confirmar si la prestación se creó. Revisá la lista de prestaciones antes de volver a intentarlo."
    : stale
      ? undefined
      : form?.error}
  {fieldErrors}
  bind:errorBannerEl={banner}
  backHref="/treatments"
  backLabel="Volver a las prestaciones"
>
  {#if data.specialties.length === 0}
    <p class="auth-help-text">
      Para crear una prestación hace falta una especialidad. Se crean desde la
      ficha de un <a href="/dentists">odontólogo</a>.
    </p>
  {:else}
    <form method="POST" class="auth-form" use:enhance={handleEnhance}>
      <p class="auth-required-legend">
        Los campos marcados con <span aria-hidden="true">*</span> son obligatorios.
      </p>

      <TreatmentFields values={typed ?? EMPTY} {fieldErrors}>
        <div class="mb-3">
          <label for="specialtyId" class="form-label"
            >Especialidad <span aria-hidden="true">*</span></label
          >
          <select
            id="specialtyId"
            name="specialtyId"
            class="form-select auth-input"
            class:is-invalid={Boolean(specialtyError)}
            aria-invalid={specialtyError ? "true" : undefined}
            aria-describedby="specialtyId-help"
            required
            bind:value={specialtyId}
          >
            <option value="" disabled>Seleccioná una especialidad...</option>
            {#each data.specialties as specialty (specialty.id)}
              <option value={String(specialty.id)}>{specialty.name}</option>
            {/each}
          </select>
          <p id="specialtyId-help" class="auth-help-text">
            Después de crearla no se puede cambiar.
          </p>
        </div>
      </TreatmentFields>

      <div class="auth-actions">
        <a href="/treatments" class="btn btn-outline-primary">Cancelar</a>
        <button
          type="submit"
          class="btn auth-btn-primary"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Guardando..." : "Crear prestación"}
        </button>
      </div>
    </form>
  {/if}
</FormCard>
