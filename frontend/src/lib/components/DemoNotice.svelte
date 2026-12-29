<script>
  /**
   * `null` means the backend could not say; `undefined` means not provided.
   *
   * @type {{ demo?: import('#lib/server/demoConfig.js').DemoConfig | null }}
   */
  let { demo } = $props();
</script>

{#if demo?.demoMode}
  <div class="container mt-3 mb-0">
    <div class="alert alert-warning mb-0" role="note">
      <i class="bi bi-exclamation-triangle me-2" aria-hidden="true"></i>
      <strong>Esto es una demostración.</strong>
      Los datos son compartidos. No ingreses datos personales ni clínicos reales.
      No brinda atención médica.
      {#if demo.demoResetEnabled}
        Los datos de la demo se restablecen periódicamente.
      {/if}
    </div>
  </div>
{:else if demo === null}
  <div class="container mt-3 mb-0">
    <div class="alert alert-warning mb-0" role="note">
      <i class="bi bi-exclamation-triangle me-2" aria-hidden="true"></i>
      No pudimos comprobar si este sitio es una demostración. Por las dudas, no ingreses
      datos personales ni clínicos reales.
    </div>
  </div>
{/if}
