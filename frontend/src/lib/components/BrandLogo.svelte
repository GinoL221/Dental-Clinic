<script>
  /** @type {"full" | "mark"} */
  export let variant = "full";
  /** @type {"brand" | "ink" | "inverse"} */
  export let tone = "brand";
  /** @type {boolean} */
  export let decorative = false;
  /** @type {string} */
  export let label = "Dental Clinic";
  /** @type {string} */
  export let className = "";

  $: viewBox = variant === "mark" ? "0 0 580 640" : "0 0 1576 640";
  $: svgClass = [
    "brand-logo",
    variant === "mark" ? "brand-logo--mark" : "",
    tone !== "brand" ? `brand-logo--${tone}` : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
</script>

<svg
  class={svgClass}
  {viewBox}
  role={decorative ? undefined : "img"}
  aria-label={decorative ? undefined : label}
  aria-hidden={decorative ? "true" : undefined}
>
  <g transform="scale(.66667)">
    <path
      class="brand-tooth-outline"
      d="M450 83C410 83 375 68 340 52C290 30 240 20 190 22C90 24 28 105 28 225C28 320 42 385 68 455C100 545 105 640 130 715C160 820 180 928 248 928C300 928 305 860 312 790C325 650 345 570 432 570C515 570 535 650 548 760C560 860 572 928 608 928C680 928 712 825 732 725C752 620 760 550 785 465C815 370 830 320 830 220C830 100 765 22 665 22C615 22 575 35 530 55C500 68 485 83 450 83Z"
      stroke-width="41"
      stroke-linejoin="round"
    />
    <path
      class="brand-tooth-smile"
      d="M165 272C230 355 330 396 430 396C530 396 630 355 690 272"
      fill="none"
      stroke-width="41"
      stroke-linecap="round"
    />
  </g>
  {#if variant === "full"}
    <g transform="translate(650 100) scale(.55556)">
      <path
        class="brand-word-primary"
        d="M55 66H150C245 66 300 125 300 211S245 356 150 356H55ZM113 118V304H150C205 304 240 268 240 211S205 118 150 118ZM362 66H548V118H420V183H525V236H420V304H550V356H362ZM603 66H660L808 250V66H865V356H810L660 170V356H603ZM915 66H1145V118H1060V356H1000V118H915ZM1150 356L1255 66H1320L1425 356H1362L1342 298H1232L1212 356ZM1250 247H1325L1288 135ZM1478 66H1537V303H1650V356H1478Z"
        fill-rule="evenodd"
      />
      <path
        class="brand-word-secondary"
        d="M362 500H408V731H515V774H362ZM588 500H632V774H588ZM712 500H757L900 690V500H943V774H902L755 580V774H712ZM1022 500H1067V774H1022Z"
      />
      <path
        class="brand-word-stroke"
        d="M272 563C248 533 215 519 180 519C115 519 62 571 62 636S115 752 180 752C215 752 248 738 272 708M1355 563C1330 533 1297 519 1262 519C1196 519 1142 571 1142 636S1196 752 1262 752C1297 752 1330 738 1355 708"
        fill="none"
        stroke-width="45"
      />
    </g>
  {/if}
</svg>

<style>
  .brand-logo {
    display: block;
    height: 3rem;
    width: auto;
    aspect-ratio: 1576 / 640;
    --lb: var(--logo-blue);
    --lm: var(--logo-mint);
    --lf: var(--white);
  }

  .brand-logo--mark {
    aspect-ratio: 580 / 640;
  }

  .brand-logo--ink {
    --lb: var(--ink);
    --lm: var(--ink);
    --lf: var(--white);
  }

  .brand-logo--inverse {
    --lb: var(--white);
    --lm: var(--white);
    --lf: var(--ink);
  }

  .brand-tooth-outline {
    fill: var(--lf);
    stroke: var(--lb);
  }

  .brand-tooth-smile,
  .brand-word-stroke {
    stroke: var(--lm);
  }

  .brand-word-primary {
    fill: var(--lb);
  }

  .brand-word-secondary {
    fill: var(--lm);
  }
</style>
