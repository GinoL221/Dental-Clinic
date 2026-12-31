<script>
  import { tick } from "svelte";
  import { enhance } from "$app/forms";
  import { page } from "$app/state";
  import FormCard from "#lib/components/FormCard.svelte";
  import TreatmentFields from "#lib/components/TreatmentFields.svelte";
  import { createKeepingEnhance } from "#lib/utils/keepingEnhance.js";
  import { dentistName } from "#lib/utils/treatments.js";

  /** @type {import('./$types').PageData} */
  export let data;
  /** @type {import('./$types').ActionData} */
  export let form = null;

  let isSubmitting = false;
  let lost = false;
  let lostDentist = false;
  // From sending either form until its answer: earlier messages no longer apply.
  let stale = false;
  /** @type {HTMLElement | null} */
  let banner = null;
  /** @type {any} */
  let typed = null;
  let active = true;
  let applied = "";

  function startOver() {
    lost = false;
    lostDentist = false;
    stale = true;
  }

  const saveEnhance = createKeepingEnhance({
    onStart: () => {
      isSubmitting = true;
      startOver();
    },
    onDone: async (wasLost) => {
      isSubmitting = false;
      lost = wasLost;
      stale = wasLost;
      await tick();
      banner?.focus();
    },
  });

  /** @type {HTMLElement | null} */
  let pressed = null;

  // The button stays enabled and takes focus back, which applying the result
  // drops; a second submit is cancelled.
  const dentistEnhance = createKeepingEnhance({
    onStart: (/** @type {HTMLElement | null} */ submitter = null) => {
      startOver();
      pressed = submitter;
    },
    onDone: async (wasLost) => {
      lostDentist = wasLost;
      stale = wasLost;
      await tick();
      pressed?.focus();
    },
  });

  // A dentist action answers without the form's data: keep what was rejected.
  $: if (form && "oldData" in form) typed = form.oldData;
  else if (form && "saved" in form) typed = null;

  $: values = typed ?? {
    name: data.treatment.name,
    durations: data.treatment.durations,
    directBooking: data.treatment.directBooking,
    active: data.treatment.active,
  };
  // Only new values replace the box, so a reload keeps unsaved edits.
  /** @param {{ active: boolean }} next */
  function apply(next) {
    const signature = JSON.stringify(next);
    if (signature === applied) return;
    applied = signature;
    active = next.active;
  }
  $: apply(values);
  $: specialty = data.treatment.specialty.name;
  $: feedback = stale ? null : form;
  $: justCreated =
    !form && !stale && page.url.searchParams.get("created") === "true";
  $: dentistError = lostDentist
    ? "No pudimos confirmar el cambio. Actualizá la página para comprobarlo."
    : feedback && "dentistError" in feedback
      ? feedback.dentistError
      : null;
</script>

<svelte:head>
  <title>Editar prestación | Dental Clinic</title>
</svelte:head>

<FormCard
  title="Editar prestación"
  subtitle="{data.treatment.name}, de {specialty}"
  error={lost
    ? "No pudimos confirmar si los cambios de la prestación se guardaron. Revisá la lista de prestaciones antes de volver a intentarlo."
    : feedback && "error" in feedback
      ? feedback.error
      : undefined}
  fieldErrors={feedback && "fieldErrors" in feedback
    ? feedback.fieldErrors
    : undefined}
  bind:errorBannerEl={banner}
  backHref="/treatments"
  backLabel="Volver a las prestaciones"
>
  <div role="status">
    {#if justCreated}
      <div class="alert alert-success">
        <i class="bi bi-check-circle me-2" aria-hidden="true"></i>
        <span>Prestación creada. Ahora habilitá a quienes la realizan.</span>
      </div>
    {:else if feedback && "saved" in feedback}
      <div class="alert alert-success">
        <i class="bi bi-check-circle me-2" aria-hidden="true"></i>
        <span>Cambios guardados.</span>
      </div>
    {/if}
  </div>

  <form
    method="POST"
    action="?/update"
    class="auth-form"
    use:enhance={saveEnhance}
  >
    <p class="auth-required-legend">
      Los campos marcados con <span aria-hidden="true">*</span> son obligatorios.
    </p>

    <TreatmentFields
      {values}
      fieldErrors={feedback && "fieldErrors" in feedback
        ? feedback.fieldErrors
        : undefined}
    >
      <dl class="admin-fixed-field">
        <dt>Especialidad</dt>
        <dd>{specialty}</dd>
      </dl>
    </TreatmentFields>

    <div class="mb-3">
      <label class="admin-choice">
        <input
          type="checkbox"
          class="form-check-input"
          name="active"
          bind:checked={active}
          aria-describedby="active-help"
        />
        Prestación activa
      </label>
      <p id="active-help" class="auth-help-text">
        Desactivarla no la borra: podés reactivarla cuando quieras.
      </p>
    </div>

    <div class="auth-actions">
      <a href="/treatments" class="btn btn-outline-primary">Cancelar</a>
      <button
        type="submit"
        class="btn auth-btn-primary"
        disabled={isSubmitting}
      >
        {isSubmitting ? "Guardando..." : "Guardar cambios"}
      </button>
    </div>
  </form>

  <section class="auth-section-divider" aria-labelledby="dentists-heading">
    <h2 id="dentists-heading" class="auth-section-heading mb-3">
      Odontólogos habilitados
    </h2>

    <div role="status">
      {#if feedback && "dentistMessage" in feedback}
        <div class="alert alert-success">
          <i class="bi bi-check-circle me-2" aria-hidden="true"></i>
          <span>{feedback.dentistMessage}</span>
        </div>
      {/if}
    </div>
    {#if dentistError}
      <div class="alert alert-danger" role="alert">
        <i class="bi bi-exclamation-triangle me-2" aria-hidden="true"></i>
        <span>{dentistError}</span>
      </div>
    {/if}
    {#if data.dentistsUnavailable}
      <div class="alert alert-warning" role="status">
        <i class="bi bi-exclamation-triangle me-2" aria-hidden="true"></i>
        <span>
          No pudimos cargar los odontólogos. Actualizá la página para habilitar
          a otros.
        </span>
      </div>
    {/if}

    {#if data.dentists.length > 0}
      <ul class="admin-dentist-list">
        {#each data.dentists as dentist (dentist.id)}
          <li>
            <span class="admin-dentist-name">
              {dentistName(dentist)}
              <span class="admin-dentist-state">
                {dentist.enabled ? "Habilitado" : "No habilitado"}
              </span>
            </span>
            <form
              method="POST"
              action={dentist.enabled ? "?/disable" : "?/enable"}
              use:enhance={dentistEnhance}
            >
              <input type="hidden" name="dentistId" value={dentist.id} />
              <button
                type="submit"
                class="btn btn-outline-primary"
                aria-label="{dentist.enabled
                  ? 'Deshabilitar'
                  : 'Habilitar'} a {dentistName(dentist)}"
              >
                {dentist.enabled ? "Deshabilitar" : "Habilitar"}
              </button>
            </form>
          </li>
        {/each}
      </ul>
    {:else if !data.dentistsUnavailable}
      <p class="auth-help-text">
        Ningún odontólogo tiene la especialidad {specialty}. Asignala desde la
        <a href="/dentists">ficha del odontólogo</a> para poder habilitarlo.
      </p>
    {/if}
  </section>
</FormCard>
