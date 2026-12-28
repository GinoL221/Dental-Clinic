<script>
  /** @type {string} */
  export let title = "No se encontraron resultados";
  /** @type {string} */
  export let message = "Modificá tu búsqueda o agregá un nuevo registro.";
  /** @type {string | undefined} */
  export let icon = undefined;
  /** @type {"empty" | "error"} */
  export let variant = "empty";
  /** @type {2 | 3 | 4 | 5 | 6} */
  export let level = 2;
</script>

<div class="empty-state text-center py-5" data-icon={icon}>
  <svg class="empty-state-art" viewBox="-20 -20 900 990" aria-hidden="true">
    <path
      class="empty-tooth-outline"
      d="M450 83C410 83 375 68 340 52C290 30 240 20 190 22C90 24 28 105 28 225C28 320 42 385 68 455C100 545 105 640 130 715C160 820 180 928 248 928C300 928 305 860 312 790C325 650 345 570 432 570C515 570 535 650 548 760C560 860 572 928 608 928C680 928 712 825 732 725C752 620 760 550 785 465C815 370 830 320 830 220C830 100 765 22 665 22C615 22 575 35 530 55C500 68 485 83 450 83Z"
      stroke-width="41"
      stroke-linejoin="round"
    />
    {#if variant === "error"}
      <path
        class="empty-tooth-frown"
        d="M235 385C315 315 545 315 625 385"
        fill="none"
        stroke-width="41"
        stroke-linecap="round"
      />
      <circle class="empty-error-badge" cx="750" cy="140" r="108" />
      <path
        class="empty-error-mark"
        d="M750 84v68M750 184v4"
        fill="none"
        stroke-width="32"
        stroke-linecap="round"
      />
    {:else}
      <path
        class="empty-tooth-smile"
        d="M165 272C230 355 330 396 430 396C530 396 630 355 690 272"
        fill="none"
        stroke-width="41"
        stroke-linecap="round"
      />
    {/if}
  </svg>
  <svelte:element this={`h${level}`} class="empty-state-title mt-3"
    >{title}</svelte:element
  >
  <p class="empty-state-message">{message}</p>
</div>

<style>
  .empty-state {
    display: grid;
    justify-items: center;
    gap: var(--s-2);
  }

  .empty-tooth-outline {
    fill: var(--white);
    stroke: var(--blue-dark);
  }

  .empty-tooth-smile {
    stroke: var(--logo-mint);
  }

  .empty-tooth-frown {
    stroke: var(--control-line);
  }

  .empty-error-badge {
    fill: var(--danger);
  }

  .empty-error-mark {
    stroke: var(--white);
  }

  .empty-state-title {
    color: var(--ink);
    font-size: var(--fs-5);
    font-weight: 900;
    margin-bottom: 0;
  }

  .empty-state-message {
    color: var(--ink-2);
    max-width: 44ch;
    margin-bottom: 0;
  }
</style>
