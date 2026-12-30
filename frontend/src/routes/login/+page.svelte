<script>
  import { enhance } from "$app/forms";
  import { page } from "$app/state";
  import FormCard from "#lib/components/FormCard.svelte";
  import PasswordField from "#lib/components/PasswordField.svelte";
  import { createSubmitEnhance } from "#lib/utils/formEnhance.js";
  import { sanitizeRedirectTarget } from "#lib/validation/redirectTo.js";

  /** @type {import('./$types').PageData} */
  export let data;
  /** @type {import('./$types').ActionData} */
  export let form;

  const demoAccounts = [
    {
      role: "ADMIN",
      email: "admin@dentalclinic.com",
      pass: "admin123",
    },
    {
      role: "DENTIST",
      email: "maria.gonzalez@dentalclinic.com",
      pass: "maria123",
    },
    {
      role: "PATIENT",
      email: "juan.perez@email.com",
      pass: "juan123",
    },
  ];

  let submitting = false;
  const handleEnhance = createSubmitEnhance((v) => (submitting = v));

  /** @param {string | null} raw */
  function getSafeRedirect(raw) {
    return sanitizeRedirectTarget(raw) || "";
  }

  /** @param {string | null} raw */
  function getRegisterHref(raw) {
    const safeRedirect = getSafeRedirect(raw);
    return safeRedirect
      ? `/users/register?redirectTo=${encodeURIComponent(safeRedirect)}`
      : "/users/register";
  }
</script>

<svelte:head>
  <title>Ingresar | Dental Clinic</title>
</svelte:head>

<FormCard
  title="Ingresar"
  subtitle="Accedé a tu cuenta de la clínica"
  error={form?.errors?.general?.msg}
>
  {#if page.url.searchParams.get("registered") === "true" && !form?.errors?.general?.msg}
    <div class="alert alert-success mb-3" role="status">
      <i class="bi bi-check-circle me-2" aria-hidden="true"></i>
      Cuenta creada correctamente. Ya podés iniciar sesión.
    </div>
  {:else if page.url.searchParams.get("passwordChanged") === "true" && !form?.errors?.general?.msg}
    <div class="alert alert-success mb-3" role="status">
      <i class="bi bi-check-circle me-2" aria-hidden="true"></i>
      Contraseña actualizada correctamente. Iniciá sesión con tu nueva clave.
    </div>
  {/if}

  <form
    id="loginForm"
    class="auth-form"
    method="POST"
    use:enhance={handleEnhance}
  >
    <input
      type="hidden"
      name="redirectTo"
      value={getSafeRedirect(page.url.searchParams.get("redirectTo"))}
    />
    <div class="mb-3">
      <label for="email" class="form-label">
        Correo electrónico <span aria-hidden="true">*</span>
      </label>
      <input
        type="email"
        class="form-control auth-input"
        id="email"
        name="email"
        placeholder="ejemplo@correo.com"
        autocomplete="username"
        autocorrect="off"
        autocapitalize="none"
        spellcheck="false"
        enterkeyhint="next"
        value={form?.oldData?.email || ""}
        required
      />
    </div>

    <PasswordField
      id="password"
      name="password"
      label="Contraseña"
      placeholder="********"
      autocomplete="current-password"
      enterkeyhint="done"
      required
      wrapperClass="mb-4"
    />

    <button
      type="submit"
      class="btn auth-btn-primary w-100 mb-3"
      disabled={submitting}
    >
      {submitting ? "Ingresando..." : "Ingresar"}
    </button>

    <div class="auth-footer">
      <p>
        ¿No tenés una cuenta?
        <a
          href={getRegisterHref(page.url.searchParams.get("redirectTo"))}
          class="auth-link">Registrate aquí</a
        >
      </p>
      <p class="auth-help-text mt-2">
        ¿Olvidaste tu contraseña? Contactá a la administración de la clínica.
      </p>

      {#if data?.demo?.demoMode}
        <details class="auth-demo-details mt-3">
          <summary>Ver cuentas de demo</summary>
          <ul class="auth-demo-list">
            {#each demoAccounts as account (account.role)}
              <li>
                <strong>{account.role}</strong>
                <span
                  ><code>{account.email}</code> ·
                  <code>{account.pass}</code></span
                >
              </li>
            {/each}
          </ul>
        </details>
      {/if}
    </div>
  </form>
</FormCard>
