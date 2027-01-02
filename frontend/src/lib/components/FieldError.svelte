<script>
  /**
   * The message under a field. Its id is what the field names in
   * `aria-describedby`.
   *
   * @type {{ name: string, error?: string }}
   */
  let { name, error } = $props();
</script>

{#if error}
  <p id="{name}-error" class="field-error">{error}</p>
{/if}
