<script>
  import { applyAction, enhance } from "$app/forms";
  import { tick } from "svelte";
  import DemoCredentials from "./DemoCredentials.svelte";
  import FormCard from "./FormCard.svelte";

  /**
   * @type {{
   *   form?: any,
   *   redirectTo?: string,
   *   loginHref: string,
   *   resetEnabled?: boolean,
   * }}
   */
  let { form, redirectTo = "", loginHref, resetEnabled = false } = $props();

  let submitting = $state(false);
  let lostResponse = $state(false);
  /** @type {HTMLElement | null} */
  let errorBannerEl = $state(null);

  const error = $derived(
    lostResponse
      ? "No pudimos confirmar si se creó la cuenta de prueba. Sus datos no se pueden recuperar; si querés seguir, generá una cuenta nueva."
      : form?.errors?.general?.msg,
  );

  /** @type {import('$app/forms').SubmitFunction} */
  function handleSubmit({ cancel }) {
    if (submitting) {
      cancel();
      return;
    }
    submitting = true;
    lostResponse = false;
    return async ({ result }) => {
      try {
        if (result.type === "error") {
          lostResponse = true;
        } else {
          // Not update(): refreshing loaders would see the new session, redirect
          // away and lose the credentials that are only shown here.
          await applyAction(result);
        }
        await tick();
        errorBannerEl?.focus();
      } finally {
        submitting = false;
      }
    };
  }
</script>

<FormCard
  title={form?.demoAccount
    ? "Tu cuenta de prueba está lista"
    : "Probar como paciente"}
  subtitle={form?.demoAccount
    ? undefined
    : "Creamos una cuenta ficticia: no tenés que escribir ningún dato"}
  {error}
  bind:errorBannerEl
>
  {#if form?.demoAccount}
    <DemoCredentials
      account={form.demoAccount}
      continueTo={form.continueTo}
      {resetEnabled}
    />
  {:else}
    <form class="auth-form" method="POST" use:enhance={handleSubmit}>
      <input type="hidden" name="demo" value="1" />
      <input type="hidden" name="redirectTo" value={redirectTo} />
      <button
        type="submit"
        class="btn auth-btn-primary w-100 mb-3"
        disabled={submitting}
      >
        {submitting ? "Creando cuenta..." : "Crear cuenta de prueba"}
      </button>
    </form>
    <p class="auth-footer">
      ¿Ya tenés una cuenta?
      <a href={loginHref} class="auth-link">Iniciá sesión aquí</a>
    </p>
  {/if}
</FormCard>
