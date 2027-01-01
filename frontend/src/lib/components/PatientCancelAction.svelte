<script>
  import {
    formatClinicDateLong,
    patientCancelDeadline,
  } from "#lib/utils/clinicClock.js";

  /** Longest delay setTimeout accepts; a longer one would fire at once. */
  const MAX_DELAY_MS = 2 ** 31 - 1;

  /**
   * @type {{
   *   appointment: { status?: string, date: string, time: string },
   *   clinicNow: Date,
   *   onCancel: () => void,
   * }}
   */
  let { appointment, clinicNow, onCancel } = $props();

  const loadedAt = $derived(clinicNow.getTime());
  const deadline = $derived(patientCancelDeadline(appointment));
  let expired = $state(false);
  const available = $derived(loadedAt <= deadline && !expired);

  $effect(() => {
    // Count from the server's time, so a wrong device clock does not matter.
    const offset = loadedAt - Date.now();
    const lastMoment = deadline;
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;

    function check() {
      clearTimeout(timer);
      const remaining = lastMoment - (Date.now() + offset);
      // Reading `expired` here would rerun the effect and restart the count.
      const open = remaining >= 0;
      expired = !open;
      if (open) {
        timer = setTimeout(check, Math.min(remaining + 1, MAX_DELAY_MS));
      }
    }

    check();
    // Timers stop while a phone is locked, so check again when the page returns.
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  });
</script>

{#if available}
  <button
    type="button"
    class="btn btn-danger-outline"
    aria-label={`Cancelar turno del ${formatClinicDateLong(appointment.date)} a las ${appointment.time}`}
    onclick={onCancel}
  >
    Cancelar turno
  </button>
{:else}
  <span class="patient-cancel-note"
    >Falta menos de una hora: para cancelarlo, comunicate con la clínica.</span
  >
{/if}
