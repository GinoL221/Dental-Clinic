<script>
  import { enhance } from "$app/forms";
  import { page } from "$app/state";
  import { tick } from "svelte";
  import DemoRegistration from "#lib/components/DemoRegistration.svelte";
  import FormCard from "#lib/components/FormCard.svelte";
  import PasswordField from "#lib/components/PasswordField.svelte";
  import {
    validateRegisterField,
    validateRegisterForm,
  } from "#lib/validation/registerForm.js";
  import { sanitizeRedirectTarget } from "#lib/validation/redirectTo.js";

  export let form;
  /** @type {import('./$types').PageData | undefined} */
  export let data = undefined;

  /** @param {string | null} raw */
  function getSafeRedirect(raw) {
    return sanitizeRedirectTarget(raw) || "";
  }

  /** @param {string | null} raw */
  function getLoginHref(raw) {
    const safeRedirect = getSafeRedirect(raw);
    return safeRedirect
      ? `/login?redirectTo=${encodeURIComponent(safeRedirect)}`
      : "/login";
  }

  const FIELD_ORDER = [
    "firstName",
    "lastName",
    "email",
    "cardIdentity",
    "phone",
    "street",
    "number",
    "location",
    "province",
    "password",
    "confirmPassword",
  ];

  /** @type {HTMLElement | null} */
  let errorBannerEl = null;

  /** @type {import('#lib/validation/registerForm.js').RegisterValues} */
  let values = {
    firstName: String(form?.oldData?.firstName || ""),
    lastName: String(form?.oldData?.lastName || ""),
    email: String(form?.oldData?.email || ""),
    cardIdentity: String(form?.oldData?.cardIdentity || ""),
    phone: String(form?.oldData?.phone || ""),
    street: String(form?.oldData?.street || ""),
    number: String(form?.oldData?.number || ""),
    location: String(form?.oldData?.location || ""),
    province: String(form?.oldData?.province || ""),
    password: "",
    confirmPassword: "",
  };

  /** @type {Record<string, string>} */
  let fieldErrors = {};
  /** @type {Record<string, boolean>} */
  let touched = {};

  /**
   * @param {string} name
   * @param {string} value
   */
  function validateAndTrack(name, value) {
    const error = validateRegisterField(name, value, values);
    fieldErrors = { ...fieldErrors, [name]: error };
    if (error) {
      touched = { ...touched, [name]: true };
    }
  }

  /** @param {string} name */
  function handleBlur(name) {
    validateAndTrack(name, values[name]);
  }

  /** @param {string} name */
  function handleInput(name) {
    if (touched[name]) {
      validateAndTrack(name, values[name]);
    }
  }

  /** @param {Record<string, string>} errors */
  function focusFirstInvalidField(errors) {
    const firstInvalid = FIELD_ORDER.find((name) => errors[name]);
    if (firstInvalid) {
      /** @type {HTMLElement | null} */
      const el = document.getElementById(firstInvalid);
      el?.focus();
    }
  }

  function focusErrorBanner() {
    errorBannerEl?.focus();
  }

  let submitting = false;

  /** @type {import("$app/forms").SubmitFunction} */
  function handleSubmit({ cancel }) {
    if (submitting) {
      cancel();
      return;
    }
    const errors = validateRegisterForm(values);
    fieldErrors = errors;

    if (Object.keys(errors).length > 0) {
      for (const name of Object.keys(errors)) {
        touched = { ...touched, [name]: true };
      }
      cancel();
      tick().then(() => focusFirstInvalidField(errors));
      return;
    }

    submitting = true;
    return async ({ result, update }) => {
      try {
        // The action returns validation and configuration errors as plain data.
        // Refreshing the layout during an outage would unmount the draft.
        if (result.type === "success" && result.data?.success === false) {
          await update({ reset: false, refreshAll: false });
        } else {
          await update();
        }
        await tick();
        focusErrorBanner();
      } finally {
        submitting = false;
      }
    };
  }
</script>

<svelte:head>
  <title>Registro de Paciente | Dental Clinic</title>
</svelte:head>

{#if data?.demo?.demoMode}
  <DemoRegistration
    {form}
    redirectTo={getSafeRedirect(page.url.searchParams.get("redirectTo"))}
    loginHref={getLoginHref(page.url.searchParams.get("redirectTo"))}
    resetEnabled={data.demo.demoResetEnabled}
  />
{:else if data?.demo === null}
  <FormCard title="Registro de Paciente" error={form?.errors?.general?.msg}>
    <p>
      No pudimos comprobar la configuración del sitio, así que el registro no
      está disponible en este momento.
    </p>
    <a
      class="btn auth-btn-primary w-100"
      href={`/users/register${page.url.search}`}
      data-sveltekit-reload>Reintentar</a
    >
  </FormCard>
{:else}
  <FormCard
    title="Registro de Paciente"
    subtitle="Creá tu cuenta para empezar a sacar turnos"
    wide={true}
    error={form?.errors?.general?.msg}
    bind:errorBannerEl
  >
    <form
      id="registerForm"
      class="auth-form register-form"
      method="POST"
      use:enhance={handleSubmit}
    >
      <input type="hidden" id="role" name="role" value="PATIENT" />
      <input
        type="hidden"
        name="redirectTo"
        value={getSafeRedirect(page.url.searchParams.get("redirectTo"))}
      />

      <p class="auth-required-legend">
        Los campos marcados con <span aria-hidden="true">*</span> son obligatorios.
      </p>

      <!-- Datos Personales -->
      <div class="section-header mb-3">
        <h2 class="auth-section-heading">Datos Personales</h2>
      </div>

      <div class="row mb-3">
        <div class="col-md-6">
          <label for="firstName" class="form-label"
            >Nombre <span aria-hidden="true">*</span></label
          >
          <input
            type="text"
            class="form-control auth-input"
            class:is-invalid={fieldErrors.firstName}
            id="firstName"
            name="firstName"
            autocomplete="given-name"
            placeholder="Ingresá tu nombre"
            bind:value={values.firstName}
            on:blur={() => handleBlur("firstName")}
            on:input={() => handleInput("firstName")}
            aria-invalid={fieldErrors.firstName ? "true" : "false"}
            aria-describedby={fieldErrors.firstName
              ? "firstName-error"
              : undefined}
            required
            minlength="2"
          />
          {#if fieldErrors.firstName}
            <p id="firstName-error" class="field-error">
              {fieldErrors.firstName}
            </p>
          {/if}
        </div>
        <div class="col-md-6">
          <label for="lastName" class="form-label"
            >Apellido <span aria-hidden="true">*</span></label
          >
          <input
            type="text"
            class="form-control auth-input"
            class:is-invalid={fieldErrors.lastName}
            id="lastName"
            name="lastName"
            autocomplete="family-name"
            placeholder="Ingresá tu apellido"
            bind:value={values.lastName}
            on:blur={() => handleBlur("lastName")}
            on:input={() => handleInput("lastName")}
            aria-invalid={fieldErrors.lastName ? "true" : "false"}
            aria-describedby={fieldErrors.lastName
              ? "lastName-error"
              : undefined}
            required
            minlength="2"
          />
          {#if fieldErrors.lastName}
            <p id="lastName-error" class="field-error">
              {fieldErrors.lastName}
            </p>
          {/if}
        </div>
      </div>

      <!-- Correo & DNI -->
      <div class="row mb-3">
        <div class="col-md-6">
          <label for="email" class="form-label"
            >Correo electrónico <span aria-hidden="true">*</span></label
          >
          <input
            type="email"
            class="form-control auth-input"
            class:is-invalid={fieldErrors.email}
            id="email"
            name="email"
            autocomplete="username"
            spellcheck="false"
            placeholder="ejemplo@correo.com"
            bind:value={values.email}
            on:blur={() => handleBlur("email")}
            on:input={() => handleInput("email")}
            aria-invalid={fieldErrors.email ? "true" : "false"}
            aria-describedby={fieldErrors.email ? "email-error" : undefined}
            required
          />
          {#if fieldErrors.email}
            <p id="email-error" class="field-error">{fieldErrors.email}</p>
          {/if}
        </div>
        <div class="col-md-6">
          <label for="cardIdentity" class="form-label"
            >DNI <span aria-hidden="true">*</span></label
          >
          <input
            type="text"
            class="form-control auth-input"
            class:is-invalid={fieldErrors.cardIdentity}
            id="cardIdentity"
            name="cardIdentity"
            inputmode="numeric"
            placeholder="12345678"
            bind:value={values.cardIdentity}
            on:blur={() => handleBlur("cardIdentity")}
            on:input={() => handleInput("cardIdentity")}
            aria-invalid={fieldErrors.cardIdentity ? "true" : "false"}
            aria-describedby={fieldErrors.cardIdentity
              ? "cardIdentity-error"
              : undefined}
            required
          />
          {#if fieldErrors.cardIdentity}
            <p id="cardIdentity-error" class="field-error">
              {fieldErrors.cardIdentity}
            </p>
          {/if}
        </div>
      </div>

      <div class="row mb-3">
        <div class="col-md-6">
          <label for="phone" class="form-label"
            >Teléfono <span aria-hidden="true">*</span></label
          >
          <input
            type="tel"
            class="form-control auth-input"
            class:is-invalid={fieldErrors.phone}
            id="phone"
            name="phone"
            autocomplete="tel"
            placeholder="11 1234-5678"
            bind:value={values.phone}
            on:blur={() => handleBlur("phone")}
            on:input={() => handleInput("phone")}
            aria-invalid={fieldErrors.phone ? "true" : "false"}
            aria-describedby={fieldErrors.phone ? "phone-error" : undefined}
            required
          />
          {#if fieldErrors.phone}
            <p id="phone-error" class="field-error">{fieldErrors.phone}</p>
          {/if}
        </div>
      </div>

      <!-- Dirección -->
      <div class="section-header mb-3">
        <h2 class="auth-section-heading">Dirección</h2>
      </div>

      <div class="row mb-3">
        <div class="col-md-6">
          <label for="street" class="form-label"
            >Calle <span aria-hidden="true">*</span></label
          >
          <input
            type="text"
            class="form-control auth-input"
            class:is-invalid={fieldErrors.street}
            id="street"
            name="street"
            autocomplete="street-address"
            placeholder="Av. Principal"
            bind:value={values.street}
            on:blur={() => handleBlur("street")}
            on:input={() => handleInput("street")}
            aria-invalid={fieldErrors.street ? "true" : "false"}
            aria-describedby={fieldErrors.street ? "street-error" : undefined}
            required
          />
          {#if fieldErrors.street}
            <p id="street-error" class="field-error">{fieldErrors.street}</p>
          {/if}
        </div>
        <div class="col-md-6">
          <label for="number" class="form-label"
            >Número <span aria-hidden="true">*</span></label
          >
          <input
            type="text"
            inputmode="numeric"
            class="form-control auth-input"
            class:is-invalid={fieldErrors.number}
            id="number"
            name="number"
            placeholder="123"
            pattern="[0-9]+"
            maxlength="10"
            title="Ingresá solo números (ej: 123)"
            bind:value={values.number}
            on:blur={() => handleBlur("number")}
            on:input={() => handleInput("number")}
            aria-invalid={fieldErrors.number ? "true" : "false"}
            aria-describedby={fieldErrors.number ? "number-error" : undefined}
            required
          />
          {#if fieldErrors.number}
            <p id="number-error" class="field-error">{fieldErrors.number}</p>
          {/if}
        </div>
      </div>

      <div class="row mb-3">
        <div class="col-md-6">
          <label for="location" class="form-label"
            >Localidad <span aria-hidden="true">*</span></label
          >
          <input
            type="text"
            class="form-control auth-input"
            class:is-invalid={fieldErrors.location}
            id="location"
            name="location"
            autocomplete="address-level2"
            placeholder="Ciudad"
            bind:value={values.location}
            on:blur={() => handleBlur("location")}
            on:input={() => handleInput("location")}
            aria-invalid={fieldErrors.location ? "true" : "false"}
            aria-describedby={fieldErrors.location
              ? "location-error"
              : undefined}
            required
          />
          {#if fieldErrors.location}
            <p id="location-error" class="field-error">
              {fieldErrors.location}
            </p>
          {/if}
        </div>
        <div class="col-md-6">
          <label for="province" class="form-label"
            >Provincia <span aria-hidden="true">*</span></label
          >
          <input
            type="text"
            class="form-control auth-input"
            class:is-invalid={fieldErrors.province}
            id="province"
            name="province"
            autocomplete="address-level1"
            placeholder="Provincia"
            bind:value={values.province}
            on:blur={() => handleBlur("province")}
            on:input={() => handleInput("province")}
            aria-invalid={fieldErrors.province ? "true" : "false"}
            aria-describedby={fieldErrors.province
              ? "province-error"
              : undefined}
            required
          />
          {#if fieldErrors.province}
            <p id="province-error" class="field-error">
              {fieldErrors.province}
            </p>
          {/if}
        </div>
      </div>

      <!-- Seguridad -->
      <div class="section-header mb-3">
        <h2 class="auth-section-heading">Seguridad</h2>
      </div>

      <div class="row mb-4">
        <PasswordField
          id="password"
          name="password"
          label="Contraseña"
          placeholder="Mínimo 6 caracteres"
          autocomplete="new-password"
          minlength={6}
          required
          wrapperClass="col-md-6"
          bind:value={values.password}
          invalid={Boolean(fieldErrors.password)}
          errorText={fieldErrors.password}
          errorId="password-error"
          on:blur={() => handleBlur("password")}
          on:input={(e) => {
            values.password = e.detail?.currentTarget?.value ?? values.password;
            handleInput("password");
          }}
        />
        <PasswordField
          id="confirmPassword"
          name="confirmPassword"
          label="Confirmar Contraseña"
          placeholder="Repití tu contraseña"
          autocomplete="new-password"
          enterkeyhint="done"
          required
          wrapperClass="col-md-6"
          bind:value={values.confirmPassword}
          invalid={Boolean(fieldErrors.confirmPassword)}
          errorText={fieldErrors.confirmPassword}
          errorId="confirmPassword-error"
          on:blur={() => handleBlur("confirmPassword")}
          on:input={(e) => {
            values.confirmPassword =
              e.detail?.currentTarget?.value ?? values.confirmPassword;
            handleInput("confirmPassword");
          }}
        />
      </div>

      <button
        type="submit"
        class="btn auth-btn-primary w-100 mb-3"
        disabled={submitting}
      >
        <i class="bi bi-person-check me-2" aria-hidden="true"></i>{submitting
          ? "Creando cuenta..."
          : "Crear cuenta de paciente"}
      </button>
    </form>

    <div slot="footer">
      <p>
        ¿Ya tenés una cuenta?
        <a
          href={getLoginHref(page.url.searchParams.get("redirectTo"))}
          class="auth-link">Iniciá sesión aquí</a
        >
      </p>
      <div class="privacy-notice">
        <i class="bi bi-shield-check" aria-hidden="true"></i>
        <small
          >Tus datos están protegidos y solo serán utilizados para brindarte
          atención médica</small
        >
      </div>
    </div>
  </FormCard>
{/if}
