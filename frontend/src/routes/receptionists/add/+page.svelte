<script>
  import { enhance } from "$app/forms";
  import FormCard from "#lib/components/FormCard.svelte";
  import { createSubmitEnhance } from "#lib/utils/formEnhance.js";
  import { fieldErrorFor } from "#lib/utils/formatters.js";
  import TemporaryPasswordPanel from "#lib/components/TemporaryPasswordPanel.svelte";

  /** @type {import('./$types').ActionData} */
  export let form;

  let isSubmitting = false;
  const handleEnhance = createSubmitEnhance((v) => (isSubmitting = v));

  $: createdForm = form && "created" in form && form.created ? form : null;
  $: errorForm = form && "success" in form && !form.success ? form : null;
  $: fieldErrors = errorForm?.fieldErrors;
</script>

<svelte:head>
  <title>Agregar Recepcionista | Dental Clinic</title>
</svelte:head>

<FormCard
  title="Agregar Recepcionista"
  subtitle="Creá la cuenta de una persona de recepción"
  error={errorForm?.error}
  fieldErrors={errorForm?.fieldErrors}
  backHref="/receptionists"
  backLabel="Volver a las cuentas de recepción"
>
  {#if createdForm}
    <TemporaryPasswordPanel
      password={createdForm.temporaryPassword}
      notice="Esta contraseña temporal se muestra una sola vez. La persona deberá cambiarla al iniciar sesión por primera vez."
      dismissLabel="Registrar otro"
      on:dismiss={() => (form = null)}
    >
      Cuenta de <strong>{createdForm.createdName}</strong>
      ({createdForm.createdEmail}) creada correctamente.
      <a slot="actions" href="/receptionists" class="btn auth-btn-primary">
        Ir al listado
      </a>
    </TemporaryPasswordPanel>
  {:else}
    <form method="POST" class="auth-form" use:enhance={handleEnhance}>
      <p class="auth-required-legend">
        Los campos marcados con <span aria-hidden="true">*</span> son obligatorios.
      </p>

      <div class="row">
        <div class="col-md-6 mb-3">
          <label for="firstName" class="form-label"
            >Nombre <span aria-hidden="true">*</span></label
          >
          <input
            type="text"
            class="form-control auth-input"
            class:is-invalid={Boolean(fieldErrorFor(fieldErrors, "firstName"))}
            id="firstName"
            name="firstName"
            autocomplete="given-name"
            placeholder="Ingresá el nombre"
            value={errorForm?.oldData ? errorForm.oldData.firstName : ""}
            aria-invalid={fieldErrorFor(fieldErrors, "firstName")
              ? "true"
              : undefined}
            aria-describedby={fieldErrorFor(fieldErrors, "firstName")
              ? "firstName-error"
              : undefined}
            maxlength="255"
            required
          />
          {#if fieldErrorFor(fieldErrors, "firstName")}
            <p id="firstName-error" class="field-error">
              {fieldErrorFor(fieldErrors, "firstName")}
            </p>
          {/if}
        </div>
        <div class="col-md-6 mb-3">
          <label for="lastName" class="form-label"
            >Apellido <span aria-hidden="true">*</span></label
          >
          <input
            type="text"
            class="form-control auth-input"
            class:is-invalid={Boolean(fieldErrorFor(fieldErrors, "lastName"))}
            id="lastName"
            name="lastName"
            autocomplete="family-name"
            placeholder="Ingresá el apellido"
            value={errorForm?.oldData ? errorForm.oldData.lastName : ""}
            aria-invalid={fieldErrorFor(fieldErrors, "lastName")
              ? "true"
              : undefined}
            aria-describedby={fieldErrorFor(fieldErrors, "lastName")
              ? "lastName-error"
              : undefined}
            maxlength="255"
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
          type="email"
          class="form-control auth-input"
          class:is-invalid={Boolean(fieldErrorFor(fieldErrors, "email"))}
          id="email"
          name="email"
          autocomplete="email"
          autocapitalize="none"
          spellcheck="false"
          placeholder="ejemplo@email.com"
          value={errorForm?.oldData ? errorForm.oldData.email : ""}
          aria-invalid={fieldErrorFor(fieldErrors, "email")
            ? "true"
            : undefined}
          aria-describedby={fieldErrorFor(fieldErrors, "email")
            ? "email-error"
            : undefined}
          maxlength="255"
          required
        />
        {#if fieldErrorFor(fieldErrors, "email")}
          <p id="email-error" class="field-error">
            {fieldErrorFor(fieldErrors, "email")}
          </p>
        {/if}
      </div>

      <p class="auth-help-text">
        El sistema genera una contraseña temporal y la muestra una sola vez.
      </p>

      <div class="auth-actions">
        <a href="/receptionists" class="btn btn-outline-primary">Cancelar</a>
        <button
          type="submit"
          class="btn auth-btn-primary"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Guardando..." : "Crear cuenta"}
        </button>
      </div>
    </form>
  {/if}
</FormCard>
