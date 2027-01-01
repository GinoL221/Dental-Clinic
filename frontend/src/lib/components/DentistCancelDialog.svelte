<script>
  import { enhance } from "$app/forms";
  import { onDestroy, tick } from "svelte";
  import {
    appointmentRange,
    appointmentTreatment,
  } from "#lib/utils/booking.js";
  import { formatClinicDateLong } from "#lib/utils/clinicClock.js";

  /**
   * @typedef {{
   *   id: number | string;
   *   date: string;
   *   time: string;
   *   patientName: string;
   *   treatmentName?: string | null;
   *   durationMinutes?: number | null;
   * }} CancelAppointment
   */

  /** @type {CancelAppointment | null} */
  export let appointment = null;
  /** @type {string} */
  export let action = "?/updateStatus";
  /** @type {boolean} */
  export let busy = false;
  /** @type {() => void} */
  export let onClose = () => {};
  /** @type {((busy: boolean) => void) | undefined} */
  export let onBusyChange = undefined;

  /** @type {HTMLDialogElement | null} */
  let dialogEl = null;
  /** @type {HTMLButtonElement | null} */
  let keepButton = null;
  let submitting = false;
  let isShown = false;
  /** @type {CancelAppointment | null} */
  let closedForAppointment = null;

  /**
   * @param {boolean} nextBusy
   */
  function setBusy(nextBusy) {
    submitting = nextBusy;
    onBusyChange?.(nextBusy);
  }

  /**
   * @param {CancelAppointment | null} current
   * @param {HTMLDialogElement | null} el
   */
  async function syncDialog(current, el) {
    if (!el) return;
    if (current) {
      if (!isShown && current !== closedForAppointment) {
        closedForAppointment = null;
        isShown = true;
        if (typeof el.showModal === "function" && !el.open) {
          el.showModal();
        }
        await tick();
        keepButton?.focus();
      }
    } else {
      closedForAppointment = null;
      if (isShown) {
        isShown = false;
        if (typeof el.close === "function" && el.open) {
          el.close();
        }
      }
    }
  }

  $: syncDialog(appointment, dialogEl);
  $: effectiveBusy = busy || submitting;
  $: formattedDate = appointment ? formatClinicDateLong(appointment.date) : "";

  onDestroy(() => {
    if (isShown && dialogEl && typeof dialogEl.close === "function") {
      dialogEl.close();
    }
    isShown = false;
  });

  function handleKeep() {
    if (effectiveBusy) return;
    onClose();
  }

  /**
   * @param {Event} event
   */
  function handleCancel(event) {
    if (effectiveBusy) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    onClose();
  }

  function handleClose() {
    if (dialogEl) {
      dialogEl.returnValue = "";
    }
    if (isShown) {
      isShown = false;
      closedForAppointment = appointment;
      if (!effectiveBusy) {
        onClose();
      }
    }
  }

  /** @type {import('$app/forms').SubmitFunction} */
  function handleEnhance() {
    setBusy(true);
    return async ({ update }) => {
      try {
        await update();
        onClose();
      } finally {
        setBusy(false);
      }
    };
  }
</script>

<dialog
  bind:this={dialogEl}
  class="dentist-dialog"
  aria-labelledby="dentist-cancel-title"
  aria-describedby="dentist-cancel-desc"
  on:cancel={handleCancel}
  on:close={handleClose}
>
  <h2 id="dentist-cancel-title">¿Cancelar este turno?</h2>
  {#if appointment}
    <p id="dentist-cancel-desc">
      El turno del <strong>{formattedDate}</strong>,
      <strong>{appointmentRange(appointment)}</strong>, con
      <strong>{appointment.patientName}</strong> va a quedar cancelado y
      liberará el horario. Prestación: {appointmentTreatment(appointment)}.
    </p>
  {:else}
    <p id="dentist-cancel-desc">
      Confirmá si querés cancelar el turno seleccionado.
    </p>
  {/if}
  <form method="POST" {action} use:enhance={handleEnhance}>
    <input type="hidden" name="id" value={appointment?.id ?? ""} />
    <input type="hidden" name="status" value="CANCELLED" />
    <div class="dentist-dialog-actions">
      <button
        type="button"
        bind:this={keepButton}
        class="btn btn-outline-primary"
        disabled={effectiveBusy}
        on:click={handleKeep}
      >
        Mantener turno
      </button>
      <button type="submit" class="btn btn-danger" disabled={effectiveBusy}>
        {effectiveBusy ? "Cancelando…" : "Sí, cancelar"}
      </button>
    </div>
  </form>
</dialog>
