<script>
  import { createEventDispatcher, onDestroy, tick } from "svelte";

  /**
   * Native modal confirmation dialog (design.md §6.1: «Eliminar exige
   * confirmación en un diálogo propio, no confirm() del navegador»).
   * Shared by the dashboard status-change flow and the delete flows of the
   * patients/dentists/appointments lists.
   */
  const dispatch = createEventDispatcher();

  /** @type {boolean} */
  export let open = false;
  /** @type {string} */
  export let title = "Confirmar acción";
  /** @type {string} */
  export let message = "";
  /** @type {string} */
  export let warning = "";
  /** @type {string} */
  export let confirmLabel = "Confirmar";
  /** @type {string} */
  export let cancelLabel = "Cancelar";
  /** @type {boolean} */
  export let busy = false;
  /** @type {"danger" | "primary"} */
  export let variant = "danger";

  /** @type {HTMLDialogElement | null} */
  let dialogEl = null;
  /** @type {HTMLButtonElement | null} */
  let cancelButton = null;
  let isShown = false;
  let closedExternally = false;
  let pressedOutside = false;

  /**
   * @param {boolean} shouldOpen
   * @param {HTMLDialogElement | null} el
   */
  async function syncDialog(shouldOpen, el) {
    if (!el) return;
    if (shouldOpen) {
      if (!isShown && !closedExternally) {
        isShown = true;
        if (typeof el.showModal === "function" && !el.open) {
          el.showModal();
        }
        await tick();
        cancelButton?.focus();
      }
    } else {
      closedExternally = false;
      pressedOutside = false;
      if (isShown) {
        isShown = false;
        if (typeof el.close === "function" && el.open) {
          el.close();
        }
      }
    }
  }

  $: syncDialog(open, dialogEl);

  onDestroy(() => {
    if (isShown && dialogEl && typeof dialogEl.close === "function") {
      dialogEl.close();
    }
    isShown = false;
    closedExternally = false;
    pressedOutside = false;
  });

  function cancel() {
    if (busy) return;
    dispatch("cancel");
  }

  /**
   * @param {Event} event
   */
  function handleCancel(event) {
    event.preventDefault();
    cancel();
  }

  function handleClose() {
    if (dialogEl) {
      dialogEl.returnValue = "";
    }
    pressedOutside = false;
    if (isShown) {
      isShown = false;
      closedExternally = true;
      cancel();
    }
  }

  function supportsClosedBy() {
    return (
      typeof HTMLDialogElement !== "undefined" &&
      "closedBy" in HTMLDialogElement.prototype
    );
  }

  /**
   * @param {PointerEvent} event
   * @param {HTMLDialogElement} el
   * @returns {boolean}
   */
  function isOutsideDialog(event, el) {
    const rect = el.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  }

  /**
   * Fallback light-dismiss for browsers without <dialog closedby="any">
   * (e.g. Safari): require press and release outside so text-selection drags
   * ending on the backdrop do not dismiss the dialog.
   * @param {PointerEvent} event
   */
  function handlePointerDown(event) {
    if (
      supportsClosedBy() ||
      !open ||
      busy ||
      !dialogEl ||
      event.target !== dialogEl
    ) {
      pressedOutside = false;
      return;
    }
    pressedOutside = isOutsideDialog(event, dialogEl);
  }

  /**
   * @param {PointerEvent} event
   */
  function handlePointerUp(event) {
    const startedOutside = pressedOutside;
    pressedOutside = false;
    if (
      supportsClosedBy() ||
      !startedOutside ||
      !open ||
      busy ||
      !dialogEl ||
      event.target !== dialogEl
    ) {
      return;
    }
    if (isOutsideDialog(event, dialogEl)) {
      cancel();
    }
  }
</script>

<dialog
  bind:this={dialogEl}
  class="confirm-dialog"
  aria-labelledby="confirm-dialog-title"
  aria-describedby="confirm-dialog-message"
  {...{
    closedby: busy ? "none" : "any",
  }}
  on:cancel={handleCancel}
  on:close={handleClose}
  on:pointerdown={handlePointerDown}
  on:pointerup={handlePointerUp}
>
  <h2 id="confirm-dialog-title">{title}</h2>
  <p id="confirm-dialog-message">{message}</p>
  {#if warning}
    <p class="alert alert-warning" role="alert">{warning}</p>
  {/if}
  <div class="d-flex justify-content-end gap-2">
    <button
      type="button"
      bind:this={cancelButton}
      class="btn btn-sm btn-outline-primary"
      disabled={busy}
      on:click={cancel}>{cancelLabel}</button
    >
    <button
      type="button"
      class="btn btn-sm {variant === 'primary' ? 'btn-primary' : 'btn-danger'}"
      disabled={busy}
      on:click={() => {
        if (!busy) dispatch("confirm");
      }}>{confirmLabel}</button
    >
  </div>
</dialog>

<style>
  dialog.confirm-dialog {
    margin: auto;
    width: min(100% - 2rem, 30rem);
    max-height: calc(100dvh - 2rem);
    overflow: auto;
    padding: var(--s-6);
    background-color: var(--white);
    color: var(--ink);
    border: var(--b-1) solid var(--line);
    border-radius: var(--r-3);
    box-shadow: var(--e-2);
  }

  dialog.confirm-dialog:modal {
    overscroll-behavior: contain;
  }

  dialog.confirm-dialog::backdrop {
    background-color: var(--backdrop-ink);
    overflow: hidden;
    overscroll-behavior: contain;
  }

  .confirm-dialog h2 {
    font-size: var(--fs-5);
    font-weight: 900;
    color: var(--ink);
    margin-bottom: var(--s-3);
  }

  .confirm-dialog p {
    color: var(--ink-2);
    margin-bottom: var(--s-5);
  }

  .confirm-dialog .btn {
    min-height: var(--h-control);
    padding: var(--s-2) var(--s-5);
  }
</style>
