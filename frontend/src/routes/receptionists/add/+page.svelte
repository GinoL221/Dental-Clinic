<script>
  import { enhance } from "$app/forms";
  import Field from "#lib/components/Field.svelte";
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
          <Field
            name="firstName"
            label="Nombre"
            autocomplete="given-name"
            maxlength={255}
            placeholder="Ingresá el nombre"
            value={errorForm?.oldData?.firstName}
            error={fieldErrorFor(fieldErrors, "firstName")}
            required
          />
        </div>
        <div class="col-md-6 mb-3">
          <Field
            name="lastName"
            label="Apellido"
            autocomplete="family-name"
            maxlength={255}
            placeholder="Ingresá el apellido"
            value={errorForm?.oldData?.lastName}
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
          autocomplete="email"
          maxlength={255}
          placeholder="ejemplo@email.com"
          value={errorForm?.oldData?.email}
          error={fieldErrorFor(fieldErrors, "email")}
          required
        />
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
