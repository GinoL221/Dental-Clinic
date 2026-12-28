<script>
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

  /** @type {string} */
  export let date = "";
  /** @type {string} */
  export let time = "";
  /** @type {"h2" | "h3" | "div"} */
  export let headingLevel = "h2";

  /**
   * Parses an ISO YYYY-MM-DD calendar date in UTC to avoid host timezone drift.
   * @param {string} raw
   * @returns {{ day: number, weekday: string, weekdayCap: string, month: string } | null}
   */
  function parseIsoDate(raw) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
    if (!match) return null;

    const year = Number(match[1]);
    const monthIndex = Number(match[2]) - 1;
    const day = Number(match[3]);
    const utc = new Date(Date.UTC(year, monthIndex, day, 12, 0, 0));

    if (
      utc.getUTCFullYear() !== year ||
      utc.getUTCMonth() !== monthIndex ||
      utc.getUTCDate() !== day
    ) {
      return null;
    }

    const weekday = WEEKDAYS[utc.getUTCDay()];
    const month = MONTHS[monthIndex];
    const weekdayCap = weekday.charAt(0).toUpperCase() + weekday.slice(1);
    return { day, weekday, weekdayCap, month };
  }

  $: parsed = parseIsoDate(date);
  $: dateLabel = parsed
    ? `${parsed.weekday} ${parsed.day} de ${parsed.month}`
    : date || "Sin fecha";
  $: srText = time ? `${dateLabel} a las ${time}` : dateLabel;
</script>

<div class="patient-appt">
  <svelte:element this={headingLevel} class="patient-when">
    <span class="visually-hidden">{srText}</span>
    {#if parsed}
      <span class="patient-when-num" aria-hidden="true">{parsed.day}</span>
      <span class="patient-when-words" aria-hidden="true">
        <span>{parsed.weekdayCap}</span>
        <span>de {parsed.month}</span>
      </span>
    {:else}
      <span class="patient-when-words" aria-hidden="true">
        <span>{date || "Sin fecha"}</span>
      </span>
    {/if}
  </svelte:element>
  <div class="patient-sun" aria-hidden="true">
    <span>a las</span>
    <strong>{time || "--:--"}</strong>
    <svg class="patient-sun-tooth" viewBox="-20 -20 900 990" aria-hidden="true">
      <path
        class="patient-tooth-outline"
        d="M450 83C410 83 375 68 340 52C290 30 240 20 190 22C90 24 28 105 28 225C28 320 42 385 68 455C100 545 105 640 130 715C160 820 180 928 248 928C300 928 305 860 312 790C325 650 345 570 432 570C515 570 535 650 548 760C560 860 572 928 608 928C680 928 712 825 732 725C752 620 760 550 785 465C815 370 830 320 830 220C830 100 765 22 665 22C615 22 575 35 530 55C500 68 485 83 450 83Z"
        stroke-width="41"
        stroke-linejoin="round"
      />
      <path
        class="patient-tooth-smile"
        d="M165 272C230 355 330 396 430 396C530 396 630 355 690 272"
        fill="none"
        stroke-width="41"
        stroke-linecap="round"
      />
    </svg>
  </div>
</div>
