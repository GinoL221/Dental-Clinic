<script>
  import { onDestroy, tick } from "svelte";
  import { enhance } from "$app/forms";
  import { beforeNavigate } from "$app/navigation";
  import Field from "#lib/components/Field.svelte";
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
        <Field
          name="cardIdentity"
          label="DNI"
          inputmode="numeric"
          autocomplete="off"
          value={typed.cardIdentity}
          error={fieldErrorFor(fieldErrors, "cardIdentity")}
          required
        />
      </div>
      <div class="row">
        <div class="col-sm-6 mb-3">
          <Field
            name="firstName"
            label="Nombre"
            maxlength={255}
            autocomplete="off"
            value={typed.firstName}
            error={fieldErrorFor(fieldErrors, "firstName")}
            required
          />
        </div>
        <div class="col-sm-6 mb-3">
          <Field
            name="lastName"
            label="Apellido"
            maxlength={255}
            autocomplete="off"
            value={typed.lastName}
            error={fieldErrorFor(fieldErrors, "lastName")}
            required
          />
        </div>
      </div>
      <div class="mb-3">
        <Field
          name="email"
          label="Email"
          type="email"
          maxlength={255}
          autocomplete="off"
          value={typed.email}
          error={fieldErrorFor(fieldErrors, "email")}
          required
        />
      </div>
      <div class="mb-3">
        <Field
          name="phone"
          label="Teléfono"
          type="tel"
          autocomplete="off"
          value={typed.phone}
          error={fieldErrorFor(fieldErrors, "phone")}
          required
        />
      </div>
      <fieldset>
        <legend class="auth-section-heading">Dirección (opcional)</legend>
        <p class="auth-help-text">
          Si cargás la dirección, completá los cuatro campos.
        </p>
        <div class="row">
          <div class="col-sm-8 mb-3">
            <Field
              name="street"
              label="Calle"
              maxlength={255}
              autocomplete="off"
              value={typed.street}
              error={fieldErrorFor(fieldErrors, "address.street")}
            />
          </div>
          <div class="col-sm-4 mb-3">
            <Field
              name="number"
              label="Número"
              inputmode="numeric"
              autocomplete="off"
              value={typed.number}
              error={fieldErrorFor(fieldErrors, "address.number")}
            />
          </div>
          <div class="col-sm-6 mb-3">
            <Field
              name="location"
              label="Localidad"
              maxlength={255}
              autocomplete="off"
              value={typed.location}
              error={fieldErrorFor(fieldErrors, "address.location")}
            />
          </div>
          <div class="col-sm-6 mb-3">
            <Field
              name="province"
              label="Provincia"
              maxlength={255}
              autocomplete="off"
              value={typed.province}
              error={fieldErrorFor(fieldErrors, "address.province")}
            />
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
