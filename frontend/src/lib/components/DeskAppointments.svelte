<script>
  import { getStatusClass, getStatusLabel } from "#lib/utils/formatters.js";

  /**
   * Appointments as reception reads them: when, who or what, and the detail.
   *
   * @type {{
   *   rows: { id: number, day?: string, range: string, title: string, detail: string, status?: string }[],
   *   withDay?: boolean,
   * }}
   */
  let { rows, withDay = false } = $props();
</script>

<ul class="desk-appointments" class:with-day={withDay}>
  {#each rows as row (row.id)}
    <li>
      <span class="when">
        {#if row.day}{row.day},{/if}
        <span class="range">{row.range}</span>
      </span>
      <span class="main">
        <strong>{row.title}</strong>
        <span>{row.detail}</span>
      </span>
      {#if row.status && row.status !== "SCHEDULED"}
        <span class="badge {getStatusClass(row.status)}"
          >{getStatusLabel(row.status)}</span
        >
      {/if}
    </li>
  {/each}
</ul>

<style>
  .desk-appointments {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: 7.5rem minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--s-1) var(--s-4);
    padding-block: var(--s-3);
  }

  .with-day li {
    grid-template-columns: 16rem minmax(0, 1fr);
  }

  li + li {
    border-top: var(--b-1) solid var(--line);
  }

  .when {
    color: var(--ink);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }

  .range {
    white-space: nowrap;
  }

  .main {
    display: grid;
    min-width: 0;
    color: var(--ink-2);
    overflow-wrap: anywhere;
  }

  .main strong {
    color: var(--ink);
    font-weight: 700;
  }

  @media (max-width: 40rem) {
    li,
    .with-day li {
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .main {
      grid-column: 1 / -1;
    }

    .with-day .when {
      grid-column: 1 / -1;
    }

    /* Beside the time, before the patient. */
    li :global(.badge) {
      grid-area: 1 / 2;
    }
  }
</style>
