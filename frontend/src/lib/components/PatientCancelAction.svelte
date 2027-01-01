<script>
  import {
    formatClinicDateLong,
    patientCancelDeadline,
  } from "#lib/utils/clinicClock.js";
  import { watchDeadline } from "#lib/utils/deadline.js";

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
    expired = false;
    return watchDeadline(deadline - loadedAt, () => (expired = true));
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
