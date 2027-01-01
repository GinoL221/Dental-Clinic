<script>
  import { enhance } from "$app/forms";
  import { invalidateAll } from "$app/navigation";
  import { onDestroy, tick } from "svelte";
  import {
    appointmentRange,
    appointmentTreatment,
  } from "#lib/utils/booking.js";

  /**
   * @typedef {{
   *   id: number | string;
   *   date: string;
   *   time: string;
   *   dentistName: string;
   *   treatmentName?: string | null;
   *   durationMinutes?: number | null;
   * }} CancelAppointment
   */

  const WEEKDAYS = [
    "domingo",
    "lunes",
    "martes",
    "miércoles",
    "jueves",
    "viernes",
    "sábado",
  ];
  const MONTHS = [
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre",
  ];

  /** @type {CancelAppointment | null} */
  export let appointment = null;
  /** @type {string} */
  export let action = "?/cancel";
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

  /**
   * Formats an ISO YYYY-MM-DD date in Spanish without host timezone drift.
   * @param {string} raw
   * @returns {string}
   */
  function formatAppointmentDate(raw) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
    if (!match) return raw;

    const year = Number(match[1]);
    const monthIndex = Number(match[2]) - 1;
    const day = Number(match[3]);
    const utc = new Date(Date.UTC(year, monthIndex, day, 12, 0, 0));

    if (
      utc.getUTCFullYear() !== year ||
      utc.getUTCMonth() !== monthIndex ||
      utc.getUTCDate() !== day
    ) {
      return raw;
    }

    return `${WEEKDAYS[utc.getUTCDay()]} ${day} de ${MONTHS[monthIndex]}`;
  }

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
      if (!isShown) {
        isShown = true;
        if (typeof el.showModal === "function" && !el.open) {
          el.showModal();
        }
        await tick();
        keepButton?.focus();
      }
    } else if (isShown) {
      isShown = false;
      if (typeof el.close === "function") {
        el.close();
      }
    }
  }

  $: syncDialog(appointment, dialogEl);
  $: effectiveBusy = busy || submitting;
  $: formattedDate = appointment ? formatAppointmentDate(appointment.date) : "";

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

  /** @type {import('$app/forms').SubmitFunction} */
  function handleEnhance() {
    setBusy(true);
    return async ({ result, update }) => {
      try {
        await update();
        // update() only reloads on success, and a conflict means the list is out of date.
        if (result.type === "failure" && result.status === 409) {
          await invalidateAll();
        }
        onClose();
      } finally {
        setBusy(false);
      }
    };
  }
</script>

<dialog
  bind:this={dialogEl}
  class="patient-dialog"
  aria-labelledby="patient-cancel-title"
  aria-describedby="patient-cancel-desc"
  on:cancel={handleCancel}
>
  <h2 id="patient-cancel-title">¿Cancelar este turno?</h2>
  {#if appointment}
    <p id="patient-cancel-desc">
      El turno del <strong>{formattedDate}</strong>,
      <strong>{appointmentRange(appointment)}</strong>, con
      <strong>{appointment.dentistName}</strong> va a quedar cancelado y
      liberaremos el horario. Prestación: {appointmentTreatment(appointment)}.
    </p>
  {:else}
    <p id="patient-cancel-desc">
      Confirmá si querés cancelar el turno seleccionado.
    </p>
  {/if}
  <form method="POST" {action} use:enhance={handleEnhance}>
    <input type="hidden" name="id" value={appointment?.id ?? ""} />
    <div class="patient-dialog-actions">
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
