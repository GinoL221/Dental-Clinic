<script>
  import FieldError from "#lib/components/FieldError.svelte";
  import FieldFrame from "#lib/components/FieldFrame.svelte";
  import { TREATMENT_DURATIONS } from "#lib/utils/treatments.js";
  import { fieldErrorFor } from "#lib/utils/formatters.js";

  /**
   * Name, durations and direct booking, shared by the add and edit forms.
   * The default slot goes between the name and the durations.
   *
   * @type {{ name: string, durations: number[], directBooking: boolean }}
   */
  export let values;
  /** @type {Record<string, string> | undefined} */
  export let fieldErrors = undefined;

  let name = "";
  /** @type {number[]} */
  let durations = [];
  let directBooking = false;
  let applied = "";

  /**
   * Only new values replace the fields, so a reload keeps unsaved edits.
   *
   * @param {typeof values} next
   */
  function apply(next) {
    const signature = JSON.stringify(next);
    if (signature === applied) return;
    applied = signature;
    name = next.name;
    durations = [...next.durations];
    directBooking = next.directBooking;
  }
  $: apply(values);

  $: nameError = fieldErrorFor(fieldErrors, "name");
  $: durationsError = fieldErrorFor(fieldErrors, "durations");
  $: conflict = directBooking && durations.length > 1;
</script>

<div class="mb-3">
  <FieldFrame name="name" label="Nombre" error={nameError} required>
    {#snippet children(field)}
      <input
        type="text"
        class="form-control auth-input"
        class:is-invalid={field.invalid}
        id="name"
        name="name"
        autocomplete="off"
        maxlength="100"
        required
        bind:value={name}
        aria-invalid={field.invalid ? "true" : undefined}
        aria-describedby={field.describedBy}
      />
    {/snippet}
  </FieldFrame>
</div>

<slot />

<fieldset
  class="admin-choice-group"
  aria-describedby="durations-help{durationsError ? ' durations-error' : ''}"
>
  <legend class="form-label">
    Duraciones <span aria-hidden="true">*</span>
  </legend>
  <div class="admin-duration-options">
    {#each TREATMENT_DURATIONS as minutes (minutes)}
      <label class="admin-choice">
        <input
          type="checkbox"
          class="form-check-input"
          name="durations"
          value={minutes}
          bind:group={durations}
        />
        {minutes} min
      </label>
    {/each}
  </div>
  <p id="durations-help" class="auth-help-text">
    Marcá más de una si el odontólogo define cuánto dura en cada caso.
  </p>
  <FieldError name="durations" error={durationsError} />
</fieldset>

<div class="mb-3">
  <label class="admin-choice">
    <input
      type="checkbox"
      class="form-check-input"
      name="directBooking"
      bind:checked={directBooking}
      aria-describedby="directBooking-help direct-conflict"
    />
    Admite reserva directa
  </label>
  <p id="directBooking-help" class="auth-help-text">
    Se puede reservar sin indicación previa del odontólogo. Requiere una sola
    duración.
  </p>
  <div id="direct-conflict" role="status">
    {#if conflict}
      <div class="alert alert-warning mb-0">
        <i class="bi bi-exclamation-triangle me-2" aria-hidden="true"></i>
        <span>
          Una prestación con reserva directa admite una sola duración. Dejá una
          o desmarcá la reserva directa.
        </span>
      </div>
    {/if}
  </div>
</div>
