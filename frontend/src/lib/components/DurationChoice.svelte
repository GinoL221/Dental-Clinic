<script>
  /**
   * Asked only when a treatment admits several durations.
   *
   * @type {number[]}
   */
  export let options;
  /** @type {number | null} */
  export let value = null;
  /** @type {(minutes: string) => void} */
  export let onchoose;
  export let required = false;
</script>

<fieldset class="admin-choice-group">
  <legend class="form-label">
    Duración {#if required}<span aria-hidden="true">*</span>{/if}
  </legend>
  <div class="admin-duration-options">
    {#each options as minutes (minutes)}
      <label class="admin-choice">
        <input
          type="radio"
          class="form-check-input"
          name="durationChoice"
          value={minutes}
          checked={value === minutes}
          {required}
          on:change={() => onchoose(String(minutes))}
        />
        {minutes} min
      </label>
    {/each}
  </div>
</fieldset>
