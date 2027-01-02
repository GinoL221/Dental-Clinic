<script>
  import { onDestroy } from "svelte";
  import { beforeNavigate } from "$app/navigation";
  import { enhance } from "$app/forms";
  import Field from "#lib/components/Field.svelte";
  import FormCard from "#lib/components/FormCard.svelte";
  import PasswordField from "#lib/components/PasswordField.svelte";
  import { createSubmitEnhance } from "#lib/utils/formEnhance.js";
  import { fieldErrorFor } from "#lib/utils/formatters.js";

  /** @type {import('./$types').ActionData} */
  export let form;

  let isSubmitting = false;
  const handleEnhance = createSubmitEnhance((v) => (isSubmitting = v));

  /** @type {"copied" | "failed" | null} */
  let copyState = null;
  let hasCopiedPassword = false;
  let leaveWarningVisible = false;
  let copyMessage = "";
  let lastCopyMessage = "";
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let copyTimer;
  /** @type {HTMLElement | null} */
  let passwordCodeEl = null;

  $: createdForm = form && "created" in form && form.created ? form : null;
  $: errorForm = form && "success" in form && !form.success ? form : null;
  $: fieldErrors = errorForm?.fieldErrors;

  beforeNavigate(({ cancel }) => {
    if (createdForm && !hasCopiedPassword && !leaveWarningVisible) {
      cancel();
      leaveWarningVisible = true;
    }
  });

  /** @param {boolean} ok */
  function reportCopy(ok) {
    clearTimeout(copyTimer);
    copyState = null;
    copyMessage = "";

    let message = ok ? "Copiada" : "No se pudo copiar";
    if (message === lastCopyMessage) {
      message += "\u00A0";
    }
    lastCopyMessage = message;

    requestAnimationFrame(() => {
      copyState = ok ? "copied" : "failed";
      copyMessage = message;
    });

    copyTimer = setTimeout(() => {
      copyState = null;
      copyMessage = "";
    }, 2000);
  }

  async function handleCopyPassword() {
    const text =
      passwordCodeEl?.innerText.trim() || createdForm?.temporaryPassword || "";
    if (!text) return;

    try {
      await navigator.clipboard.writeText(text);
      hasCopiedPassword = true;
      leaveWarningVisible = false;
      reportCopy(true);
    } catch {
      reportCopy(false);
    }
  }

  onDestroy(() => {
    clearTimeout(copyTimer);
  });
</script>

<svelte:head>
  <title>Agregar Paciente | Dental Clinic</title>
</svelte:head>

<FormCard
  title="Agregar Paciente"
  subtitle="Registrá un nuevo paciente en la clínica"
  error={errorForm?.error}
  fieldErrors={errorForm?.fieldErrors}
  backHref="/patients"
  backLabel="Volver a la lista de pacientes"
>
  {#if createdForm}
    <div class="temp-password-panel">
      <div class="alert alert-success mb-3" role="status">
        <i class="bi bi-check-circle me-2" aria-hidden="true"></i>
        Paciente <strong>{createdForm.createdName}</strong>
        ({createdForm.createdEmail}) registrado correctamente.
      </div>

      <p class="temp-password-notice">
        Esta contraseña temporal se muestra una sola vez. El paciente deberá
        cambiarla al iniciar sesión por primera vez.
      </p>

      <div class="temp-password-row">
        <code id="temporary-password-value" bind:this={passwordCodeEl}
          >{createdForm.temporaryPassword}</code
        >
        <span class="copy-control">
          <button
            type="button"
            class="btn btn-outline-primary copy-button"
            data-copied={copyState === "copied" ? "" : undefined}
            data-failed={copyState === "failed" ? "" : undefined}
            on:click={handleCopyPassword}
          >
            <i
              class="bi {copyState === 'copied' ? 'bi-check2' : 'bi-clipboard'}"
              aria-hidden="true"
            ></i>
            <span>Copiar clave</span>
          </button>
          <span
            class="copy-feedback"
            class:is-visible={Boolean(copyMessage)}
            class:is-failed={copyState === "failed"}
            role="status"
          >
            {copyMessage}
          </span>
        </span>
      </div>

      {#if leaveWarningVisible && !hasCopiedPassword}
        <div class="alert alert-warning admin-leave-warning" role="alert">
          <i class="bi bi-exclamation-triangle me-2" aria-hidden="true"></i>
          Todavía no copiaste la clave temporal. Copiala ahora o volvé a hacer clic
          para salir sin copiarla.
        </div>
      {/if}

      <div class="auth-actions">
        <button
          type="button"
          class="btn btn-outline-primary"
          on:click={() => {
            if (!hasCopiedPassword && !leaveWarningVisible) {
              leaveWarningVisible = true;
              return;
            }
            hasCopiedPassword = false;
            leaveWarningVisible = false;
            form = null;
          }}
        >
          Registrar otro
        </button>
        <a href="/patients" class="btn auth-btn-primary">
          Ir al listado de pacientes
        </a>
      </div>
    </div>
  {:else}
    <form method="POST" class="auth-form" use:enhance={handleEnhance}>
      <p class="auth-required-legend">
        Los campos marcados con <span aria-hidden="true">*</span> son obligatorios.
      </p>

      <div class="mb-3">
        <Field
          name="cardIdentity"
          label="DNI"
          inputmode="numeric"
          placeholder="Ingresá el DNI"
          value={errorForm?.oldData?.cardIdentity}
          error={fieldErrorFor(fieldErrors, "cardIdentity")}
          required
        />
      </div>

      <div class="row">
        <div class="col-md-6 mb-3">
          <Field
            name="firstName"
            label="Nombre"
            autocomplete="given-name"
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
          placeholder="Ingresá el email"
          value={errorForm?.oldData?.email}
          error={fieldErrorFor(fieldErrors, "email")}
          required
        />
      </div>

      <div class="mb-3">
        <Field
          name="phone"
          label="Teléfono"
          type="tel"
          autocomplete="tel"
          placeholder="11 1234-5678"
          value={errorForm?.oldData?.phone}
          error={fieldErrorFor(fieldErrors, "phone")}
          required
        />
      </div>

      <div class="mb-3">
        <h2 class="auth-section-heading mt-2 mb-3">Dirección (opcional)</h2>

        <div class="row">
          <div class="col-md-8 mb-2">
            <Field
              name="street"
              label="Calle"
              autocomplete="street-address"
              placeholder="Nombre de la calle"
              value={errorForm?.oldData?.street}
              error={fieldErrorFor(fieldErrors, "address.street")}
            />
          </div>
          <div class="col-md-4 mb-2">
            <Field
              name="number"
              label="Número"
              inputmode="numeric"
              placeholder="Nº"
              value={errorForm?.oldData?.number}
              error={fieldErrorFor(fieldErrors, "address.number")}
            />
          </div>
        </div>

        <div class="row">
          <div class="col-md-6 mb-2">
            <Field
              name="location"
              label="Localidad"
              autocomplete="address-level2"
              placeholder="Ciudad/Localidad"
              value={errorForm?.oldData?.location}
              error={fieldErrorFor(fieldErrors, "address.location")}
            />
          </div>
          <div class="col-md-6 mb-2">
            <Field
              name="province"
              label="Provincia"
              autocomplete="address-level1"
              placeholder="Provincia"
              value={errorForm?.oldData?.province}
              error={fieldErrorFor(fieldErrors, "address.province")}
            />
          </div>
        </div>
      </div>

      <PasswordField
        id="password"
        name="password"
        label="Contraseña (opcional)"
        placeholder="Opcional — se genera automáticamente"
        autocomplete="new-password"
        required={false}
        invalid={Boolean(fieldErrorFor(fieldErrors, "password"))}
        errorText={fieldErrorFor(fieldErrors, "password")}
        errorId="password-error"
        helpId="password-help"
        helpText="Si se deja en blanco, el sistema genera una clave temporal aleatoria que el paciente deberá cambiar al ingresar."
      />

      <div class="auth-actions">
        <a href="/patients" class="btn btn-outline-primary">Cancelar</a>
        <button
          type="submit"
          class="btn auth-btn-primary"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Guardando..." : "Guardar Paciente"}
        </button>
      </div>
    </form>
  {/if}
</FormCard>

<style>
  .temp-password-panel {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .temp-password-notice {
    margin: 0;
    color: var(--color-texto-muted);
    font-size: 0.95rem;
  }

  .temp-password-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    padding: 0.875rem 1rem;
    background-color: var(--color-fondo-input);
    border: 1px solid var(--color-borde-suave);
    border-radius: 10px;
  }

  .temp-password-row code {
    flex: 1 1 auto;
    min-width: 0;
    padding: 0.5rem 0.75rem;
    background-color: var(--color-blanco);
    border: 1px solid var(--color-borde-suave);
    border-radius: 6px;
    color: var(--color-texto);
    font-size: 1rem;
    font-weight: 600;
    word-break: break-all;
  }

  .copy-control {
    position: relative;
    display: inline-flex;
    align-items: center;
  }

  .copy-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    min-inline-size: 44px;
    min-block-size: 44px;
    padding: 0.5rem 0.875rem;
  }

  .copy-feedback {
    position: absolute;
    inset-block-end: calc(100% + 0.4rem);
    inset-inline-end: 0;
    padding: 0.25rem 0.6rem;
    border-radius: 6px;
    background-color: var(--color-exito-texto);
    color: var(--color-blanco);
    font-size: 0.85rem;
    font-weight: 600;
    white-space: nowrap;
    pointer-events: none;
    opacity: 0;
    transition: opacity 0.15s ease;
  }

  .copy-feedback.is-visible {
    opacity: 1;
  }

  .copy-feedback.is-failed {
    background-color: var(--color-peligro-texto);
  }

  @media (prefers-reduced-motion: reduce) {
    .copy-feedback {
      transition: opacity 0.05s linear;
    }
  }
</style>
