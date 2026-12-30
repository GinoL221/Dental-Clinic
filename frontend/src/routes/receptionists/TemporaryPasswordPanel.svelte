<script>
  import { createEventDispatcher, onDestroy } from "svelte";
  import { beforeNavigate } from "$app/navigation";

  /**
   * One-time temporary password with copy control. Leaving before copying, by
   * navigating or with the dismiss button, warns once.
   */
  const dispatch = createEventDispatcher();

  /** @type {string} */
  export let password;
  /** @type {string} */
  export let notice;
  /** @type {string} */
  export let dismissLabel;

  /** @type {"copied" | "failed" | null} */
  let copyState = null;
  let hasCopiedPassword = false;
  let leaveWarningVisible = false;
  let copyMessage = "";
  let lastCopyMessage = "";
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let copyTimer;

  beforeNavigate(({ cancel }) => {
    if (!hasCopiedPassword && !leaveWarningVisible) {
      cancel();
      leaveWarningVisible = true;
    }
  });

  function dismiss() {
    if (!hasCopiedPassword && !leaveWarningVisible) {
      leaveWarningVisible = true;
      return;
    }
    dispatch("dismiss");
  }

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
    try {
      await navigator.clipboard.writeText(password);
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

<div class="temp-password-panel">
  <div class="alert alert-success mb-3" role="status">
    <i class="bi bi-check-circle me-2" aria-hidden="true"></i>
    <slot />
  </div>

  <p class="temp-password-notice">{notice}</p>

  <div class="temp-password-row">
    <code id="temporary-password-value">{password}</code>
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
      Todavía no copiaste la clave temporal. Copiala ahora o volvé a hacer clic para
      salir sin copiarla.
    </div>
  {/if}

  <div class="auth-actions">
    <button type="button" class="btn btn-outline-primary" on:click={dismiss}>
      {dismissLabel}
    </button>
    <slot name="actions" />
  </div>
</div>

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
