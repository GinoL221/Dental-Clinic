<script>
  import { onMount } from "svelte";
  import { beforeNavigate } from "$app/navigation";

  /**
   * @type {{
   *   account: { email: string, password: string },
   *   continueTo: string,
   *   resetEnabled?: boolean,
   * }}
   */
  let { account, continueTo, resetEnabled = false } = $props();

  const fields = $derived([
    {
      id: "demo-email",
      label: "Correo de prueba",
      value: account.email,
      action: "Copiar correo de prueba",
      copied: "Correo copiado.",
    },
    {
      id: "demo-password",
      label: "Contraseña de prueba",
      value: account.password,
      action: "Copiar contraseña de prueba",
      copied: "Contraseña copiada.",
    },
  ]);

  let status = $state("");
  /** @type {HTMLElement | null} */
  let heading = $state(null);

  onMount(() => heading?.focus());

  // The session cookie is new: the header and layout data still describe a
  // guest, so leaving this view has to be a full page load.
  beforeNavigate((navigation) => {
    if (navigation.willUnload || !navigation.to) return;
    navigation.cancel();
    window.location.assign(navigation.to.url.href);
  });

  /** @param {{ value: string, copied: string }} field */
  async function copy(field) {
    status = "";
    try {
      await navigator.clipboard.writeText(field.value);
      status = field.copied;
    } catch {
      status =
        "No se pudo copiar. Seleccioná el texto y copialo de forma manual.";
    }
  }
</script>

<h2 class="auth-section-heading" tabindex="-1" bind:this={heading}>
  Ya iniciaste sesión
</h2>
<p>
  Guardá estos datos si querés volver a entrar. Se muestran una sola vez.
  {#if resetEnabled}
    Dejan de funcionar cuando la demo se restablece.
  {/if}
</p>

{#each fields as field (field.id)}
  <div class="mb-3">
    <label for={field.id} class="form-label">{field.label}</label>
    <div class="d-flex flex-wrap gap-2">
      <input
        type="text"
        class="form-control auth-input flex-grow-1 w-auto"
        id={field.id}
        value={field.value}
        readonly
        autocomplete="off"
        spellcheck="false"
        onfocus={(event) => event.currentTarget.select()}
      />
      <button
        type="button"
        class="btn btn-outline-primary"
        aria-label={field.action}
        onclick={() => copy(field)}
      >
        <i class="bi bi-clipboard me-1" aria-hidden="true"></i>Copiar
      </button>
    </div>
  </div>
{/each}

<p class="auth-help-text" role="status">{status}</p>

<a class="btn auth-btn-primary w-100" href={continueTo} data-sveltekit-reload>
  {continueTo.startsWith("/appointments/add")
    ? "Continuar con mi turno"
    : "Continuar"}
</a>
