<script>
  import { formatTimeRange } from "#lib/utils/booking.js";

  /** Free start times in the staff forms. */

  /** @type {import('#lib/utils/slotLoader.js').SlotState} */
  export let slotState;
  /** @type {number | null} */
  export let duration;
  export let selected = "";
  /** Announced on every change: the count, or what is still missing. */
  export let message = "";
  /** @type {(start: string) => void} */
  export let onpick;
  /** @type {() => void} */
  export let onretry;
</script>

<div class="auth-staff-slots mb-3">
  <div class="auth-staff-slots-head">
    <span class="auth-info-label mb-0"
      >Horarios libres{duration ? ` (${duration} min)` : ""}</span
    >
  </div>
  <p class="auth-help-text mb-0" role="status">{message}</p>
  {#if slotState.error}
    <div class="auth-staff-slots-error">
      <span class="auth-help-text mb-0" role="alert">{slotState.error}</span>
      <button type="button" class="btn btn-outline-primary" on:click={onretry}>
        Reintentar
      </button>
    </div>
  {:else if slotState.slots.length > 0 && duration}
    <div
      class="auth-slot-grid mt-2"
      role="group"
      aria-label="Horarios libres disponibles"
    >
      {#each slotState.slots as slot (slot)}
        <button
          type="button"
          class="auth-slot-chip"
          aria-pressed={selected === slot}
          on:click={() => onpick(slot)}
        >
          {formatTimeRange(slot, duration)}
        </button>
      {/each}
    </div>
  {/if}
</div>
