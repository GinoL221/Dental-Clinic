<script>
  /**
   * Demo mode: the reason is one of the server's examples or blank. An existing
   * reason outside the catalog stays selectable so history is not rewritten.
   *
   * @type {{
   *   reasons: string[],
   *   value?: string,
   *   current?: string,
   *   class?: string,
   *   invalid?: boolean,
   *   describedby?: string,
   * }}
   */
  let {
    reasons,
    value = $bindable(""),
    current = "",
    class: className = "",
    invalid = false,
    describedby = undefined,
  } = $props();

  const legacy = $derived(
    current.trim() && !reasons.includes(current) ? current : "",
  );
</script>

<select
  class={className}
  class:is-invalid={invalid}
  id="description"
  name="description"
  bind:value
  aria-invalid={invalid ? "true" : undefined}
  aria-describedby={describedby}
>
  <option value="">Sin motivo</option>
  {#each reasons as reason (reason)}
    <option value={reason}>{reason}</option>
  {/each}
  {#if legacy}
    <option value={legacy}>{legacy} (motivo actual)</option>
  {/if}
</select>
