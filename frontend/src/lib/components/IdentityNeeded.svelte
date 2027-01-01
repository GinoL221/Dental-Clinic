<script>
  /** @type {{ expired?: boolean }} */
  let { expired = false } = $props();
</script>

<h2>
  {expired
    ? "La confirmación de identidad venció"
    : "Falta confirmar la identidad"}
</h2>
<p>
  Dura 30 minutos y vale solo para tu cuenta. Pedile al paciente su nombre, DNI
  y email.
</p>
<a href="/reception/patients/identify" class="btn auth-btn-primary">
  Confirmar identidad
</a>

<style>
  h2 {
    margin: 0 0 var(--s-2);
    color: var(--ink);
    font-size: var(--fs-4);
    font-weight: 800;
  }

  p {
    max-width: 65ch;
    color: var(--ink-2);
  }
</style>
