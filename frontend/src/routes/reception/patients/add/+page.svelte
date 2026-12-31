<script>
  import { onDestroy, tick } from "svelte";
  import { enhance } from "$app/forms";
  import { beforeNavigate } from "$app/navigation";
  import FormCard from "#lib/components/FormCard.svelte";
  import FrontDeskNote from "#lib/components/FrontDeskNote.svelte";
  import TemporaryPasswordPanel from "#lib/components/TemporaryPasswordPanel.svelte";
  import { createFrontDeskEnhance } from "#lib/utils/frontDeskEnhance.js";
  import { UNCONFIRMED_REGISTRATION_MESSAGE } from "#lib/utils/frontDeskMessages.js";
  import { fieldErrorFor } from "#lib/utils/formatters.js";

  /** @type {import('./$types').ActionData} */
  export let form = null;

  let pending = false;
  let lost = false;
  let visit = 0;
  let leaveWarned = false;
  /** @type {HTMLElement | undefined} */
  let leaveWarning;
  beforeNavigate(({ type, cancel }) => {
    if (type === "leave") {
      // The browser may let the user stay. Keep the pending answer valid.
      if (pending) cancel();
      return;
    }
    // The password only arrives with this answer. A "goto" is the app's own
    // redirect (an expired session), which must go through.
    if (pending && !leaveWarned && type !== "goto") {
      cancel();
      leaveWarned = true;
      tick().then(() => leaveWarning?.scrollIntoView?.({ block: "nearest" }));
      return;
    }
    visit += 1;
    pending = false;
  });
  onDestroy(() => (visit += 1));

  /** @type {HTMLElement | null} */
  let errorBanner = null;
  /** @type {HTMLElement | undefined} */
  let createdHeading;

  const submit = createFrontDeskEnhance({
    visit: () => visit,
    onStart: () => {
      pending = true;
      lost = false;
      leaveWarned = false;
    },
    onDone: async (failed) => {
      lost = failed;
      pending = false;
      await tick();
      (createdHeading ?? errorBanner)?.focus();
    },
  });

  $: created = form && "created" in form ? form : null;
  // A lost response leaves the previous attempt's answer behind: not shown again.
  $: problem = !pending && !lost && form && "success" in form ? form : null;
  $: fieldErrors =
    problem && "fieldErrors" in problem ? problem.fieldErrors : undefined;
  $: uncertain = lost || Boolean(problem && "uncertain" in problem);
  $: message = lost
    ? UNCONFIRMED_REGISTRATION_MESSAGE
    : problem && "error" in problem
      ? String(problem.error)
      : undefined;
  // Bound without a `?? ""` fallback: after server rendering, Svelte would take
  // the empty string as a change and overwrite what has been typed.
  $: typed = /** @type {Record<string, string>} */ (
    (form && "oldData" in form && form.oldData) || {}
  );
</script>

<svelte:head>
  <title>Registrar paciente | Dental Clinic</title>
</svelte:head>

<FormCard
  title="Registrar paciente"
  subtitle="Alta desde recepción"
  error={message}
  {fieldErrors}
  bind:errorBannerEl={errorBanner}
>
  {#if created}
    <h2 tabindex="-1" bind:this={createdHeading}>Paciente registrado</h2>
    <TemporaryPasswordPanel
      password={String(created.temporaryPassword)}
      notice="Esta contraseña temporal se muestra una sola vez. El paciente deberá cambiarla al iniciar sesión por primera vez."
      dismissLabel="Registrar otro"
      on:dismiss={() => (form = null)}
    >
      Paciente <strong>{created.createdName}</strong>
      ({created.createdEmail}) registrado correctamente.
      <a slot="actions" href="/reception/patients" class="btn auth-btn-primary">
        Ir a la búsqueda
      </a>
    </TemporaryPasswordPanel>
  {:else}
    {#if uncertain}
      <a href="/reception/patients" class="btn btn-outline-primary desk-check">
        Buscar el DNI
      </a>
    {/if}
    <FrontDeskNote />
    <form method="POST" class="auth-form" use:enhance={submit}>
      <p class="auth-required-legend">
        Los campos marcados con <span aria-hidden="true">*</span> son obligatorios.
      </p>
      <div class="mb-3">
        <label for="cardIdentity" class="form-label"
          >DNI <span aria-hidden="true">*</span></label
        >
        <input
          id="cardIdentity"
          name="cardIdentity"
          class="form-control auth-input"
          class:is-invalid={Boolean(fieldErrorFor(fieldErrors, "cardIdentity"))}
          type="text"
          inputmode="numeric"
          autocomplete="off"
          value={typed.cardIdentity}
          aria-invalid={fieldErrorFor(fieldErrors, "cardIdentity")
            ? "true"
            : undefined}
          aria-describedby={fieldErrorFor(fieldErrors, "cardIdentity")
            ? "cardIdentity-error"
            : undefined}
          required
        />
        {#if fieldErrorFor(fieldErrors, "cardIdentity")}
          <p id="cardIdentity-error" class="field-error">
            {fieldErrorFor(fieldErrors, "cardIdentity")}
          </p>
        {/if}
      </div>
      <div class="row">
        <div class="col-sm-6 mb-3">
          <label for="firstName" class="form-label"
            >Nombre <span aria-hidden="true">*</span></label
          >
          <input
            id="firstName"
            name="firstName"
            class="form-control auth-input"
            class:is-invalid={Boolean(fieldErrorFor(fieldErrors, "firstName"))}
            type="text"
            maxlength="255"
            autocomplete="off"
            value={typed.firstName}
            aria-invalid={fieldErrorFor(fieldErrors, "firstName")
              ? "true"
              : undefined}
            aria-describedby={fieldErrorFor(fieldErrors, "firstName")
              ? "firstName-error"
              : undefined}
            required
          />
          {#if fieldErrorFor(fieldErrors, "firstName")}
            <p id="firstName-error" class="field-error">
              {fieldErrorFor(fieldErrors, "firstName")}
            </p>
          {/if}
        </div>
        <div class="col-sm-6 mb-3">
          <label for="lastName" class="form-label"
            >Apellido <span aria-hidden="true">*</span></label
          >
          <input
            id="lastName"
            name="lastName"
            class="form-control auth-input"
            class:is-invalid={Boolean(fieldErrorFor(fieldErrors, "lastName"))}
            type="text"
            maxlength="255"
            autocomplete="off"
            value={typed.lastName}
            aria-invalid={fieldErrorFor(fieldErrors, "lastName")
              ? "true"
              : undefined}
            aria-describedby={fieldErrorFor(fieldErrors, "lastName")
              ? "lastName-error"
              : undefined}
            required
          />
          {#if fieldErrorFor(fieldErrors, "lastName")}
            <p id="lastName-error" class="field-error">
              {fieldErrorFor(fieldErrors, "lastName")}
            </p>
          {/if}
        </div>
      </div>
      <div class="mb-3">
        <label for="email" class="form-label"
          >Email <span aria-hidden="true">*</span></label
        >
        <input
          id="email"
          name="email"
          class="form-control auth-input"
          class:is-invalid={Boolean(fieldErrorFor(fieldErrors, "email"))}
          type="email"
          autocapitalize="none"
          spellcheck="false"
          maxlength="255"
          autocomplete="off"
          value={typed.email}
          aria-invalid={fieldErrorFor(fieldErrors, "email")
            ? "true"
            : undefined}
          aria-describedby={fieldErrorFor(fieldErrors, "email")
            ? "email-error"
            : undefined}
          required
        />
        {#if fieldErrorFor(fieldErrors, "email")}
          <p id="email-error" class="field-error">
            {fieldErrorFor(fieldErrors, "email")}
          </p>
        {/if}
      </div>
      <div class="mb-3">
        <label for="phone" class="form-label"
          >Teléfono <span aria-hidden="true">*</span></label
        >
        <input
          id="phone"
          name="phone"
          class="form-control auth-input"
          class:is-invalid={Boolean(fieldErrorFor(fieldErrors, "phone"))}
          type="tel"
          autocomplete="off"
          value={typed.phone}
          aria-invalid={fieldErrorFor(fieldErrors, "phone")
            ? "true"
            : undefined}
          aria-describedby={fieldErrorFor(fieldErrors, "phone")
            ? "phone-error"
            : undefined}
          required
        />
        {#if fieldErrorFor(fieldErrors, "phone")}
          <p id="phone-error" class="field-error">
            {fieldErrorFor(fieldErrors, "phone")}
          </p>
        {/if}
      </div>
      <fieldset>
        <legend class="auth-section-heading">Dirección (opcional)</legend>
        <p class="auth-help-text">
          Si cargás la dirección, completá los cuatro campos.
        </p>
        <div class="row">
          <div class="col-sm-8 mb-3">
            <label for="street" class="form-label">Calle</label>
            <input
              id="street"
              name="street"
              class="form-control auth-input"
              class:is-invalid={Boolean(
                fieldErrorFor(fieldErrors, "address.street"),
              )}
              type="text"
              maxlength="255"
              autocomplete="off"
              value={typed.street}
              aria-invalid={fieldErrorFor(fieldErrors, "address.street")
                ? "true"
                : undefined}
              aria-describedby={fieldErrorFor(fieldErrors, "address.street")
                ? "street-error"
                : undefined}
            />
            {#if fieldErrorFor(fieldErrors, "address.street")}
              <p id="street-error" class="field-error">
                {fieldErrorFor(fieldErrors, "address.street")}
              </p>
            {/if}
          </div>
          <div class="col-sm-4 mb-3">
            <label for="number" class="form-label">Número</label>
            <input
              id="number"
              name="number"
              class="form-control auth-input"
              class:is-invalid={Boolean(
                fieldErrorFor(fieldErrors, "address.number"),
              )}
              type="text"
              inputmode="numeric"
              autocomplete="off"
              value={typed.number}
              aria-invalid={fieldErrorFor(fieldErrors, "address.number")
                ? "true"
                : undefined}
              aria-describedby={fieldErrorFor(fieldErrors, "address.number")
                ? "number-error"
                : undefined}
            />
            {#if fieldErrorFor(fieldErrors, "address.number")}
              <p id="number-error" class="field-error">
                {fieldErrorFor(fieldErrors, "address.number")}
              </p>
            {/if}
          </div>
          <div class="col-sm-6 mb-3">
            <label for="location" class="form-label">Localidad</label>
            <input
              id="location"
              name="location"
              class="form-control auth-input"
              class:is-invalid={Boolean(
                fieldErrorFor(fieldErrors, "address.location"),
              )}
              type="text"
              maxlength="255"
              autocomplete="off"
              value={typed.location}
              aria-invalid={fieldErrorFor(fieldErrors, "address.location")
                ? "true"
                : undefined}
              aria-describedby={fieldErrorFor(fieldErrors, "address.location")
                ? "location-error"
                : undefined}
            />
            {#if fieldErrorFor(fieldErrors, "address.location")}
              <p id="location-error" class="field-error">
                {fieldErrorFor(fieldErrors, "address.location")}
              </p>
            {/if}
          </div>
          <div class="col-sm-6 mb-3">
            <label for="province" class="form-label">Provincia</label>
            <input
              id="province"
              name="province"
              class="form-control auth-input"
              class:is-invalid={Boolean(
                fieldErrorFor(fieldErrors, "address.province"),
              )}
              type="text"
              maxlength="255"
              autocomplete="off"
              value={typed.province}
              aria-invalid={fieldErrorFor(fieldErrors, "address.province")
                ? "true"
                : undefined}
              aria-describedby={fieldErrorFor(fieldErrors, "address.province")
                ? "province-error"
                : undefined}
            />
            {#if fieldErrorFor(fieldErrors, "address.province")}
              <p id="province-error" class="field-error">
                {fieldErrorFor(fieldErrors, "address.province")}
              </p>
            {/if}
          </div>
        </div>
      </fieldset>
      {#if pending && leaveWarned}
        <div
          class="alert alert-warning desk-leave-warning"
          role="alert"
          bind:this={leaveWarning}
        >
          <i class="bi bi-exclamation-triangle me-2" aria-hidden="true"></i>
          El registro todavía se está guardando: el paciente puede haber quedado registrado
          y, si salís ahora, se pierde la contraseña temporal. Esperá la respuesta
          o volvé a hacer clic para salir igual.
        </div>
      {/if}
      <div class="auth-actions">
        <a href="/reception/patients" class="btn btn-outline-primary">
          Cancelar
        </a>
        <button type="submit" class="btn auth-btn-primary" disabled={pending}>
          {pending ? "Guardando..." : "Registrar paciente"}
        </button>
      </div>
    </form>
  {/if}
</FormCard>

<style>
  h2,
  legend {
    font-size: var(--fs-5);
    font-weight: 800;
    color: var(--ink);
  }

  .desk-check {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: var(--h-control);
    margin-bottom: var(--s-4);
  }

  /* Focused by script so that it is announced; it is not a control. */
  h2[tabindex="-1"]:focus-visible {
    outline: none;
  }
</style>
