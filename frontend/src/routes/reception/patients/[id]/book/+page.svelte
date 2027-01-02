<script>
  import { tick, untrack } from "svelte";
  import { enhance } from "$app/forms";
  import { beforeNavigate, invalidateAll } from "$app/navigation";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import FrontDeskNote from "#lib/components/FrontDeskNote.svelte";
  import IdentityNeeded from "#lib/components/IdentityNeeded.svelte";
  import { formatTimeRange, groupBySpecialty } from "#lib/utils/booking.js";
  import {
    formatClinicDateLong,
    formatDentistDisplayName,
  } from "#lib/utils/clinicClock.js";
  import { watchDeadline } from "#lib/utils/deadline.js";
  import { createKeepingEnhance } from "#lib/utils/keepingEnhance.js";

  /** @type {{ data: import('./$types').PageData, form: import('./$types').ActionData }} */
  let { data, form } = $props();

  const answer = $derived(/** @type {any} */ (form));
  let expired = $state(false);
  // The answer only fills these on load, for a form sent without JavaScript.
  // Later answers must not undo what was chosen while waiting.
  let slot = $state(untrack(() => answer?.slot ?? answer?.noticeSlot ?? ""));
  let channel = $state(untrack(() => answer?.channel ?? ""));
  // Follows the address until another one is picked.
  let treatmentId = $derived(
    data.outcome === "shown" ? data.search.treatmentId : "",
  );
  let pending = $state(false);
  let lost = $state(false);
  let filtersChanged = $state(false);
  let rejectionMessage = $state("");
  /** @type {HTMLElement | undefined} */
  let alertEl = $state();

  const identityGone = $derived(
    expired || data.outcome === "unidentified" || answer?.unidentified,
  );
  const shown = $derived(
    data.outcome === "shown" && !identityGone ? data : null,
  );

  let lastSearch = "";
  $effect(() => {
    const current = data;
    expired = false;
    if (current.outcome !== "shown") {
      // The search form is gone: it comes back with the filters of the address.
      filtersChanged = false;
      return;
    }
    const search = JSON.stringify(current.search);
    if (search !== lastSearch) {
      filtersChanged = false;
      rejectionMessage = "";
    }
    lastSearch = search;
    return watchDeadline(current.secondsLeft * 1000, () => (expired = true));
  });

  const specialties = $derived(groupBySpecialty(shown?.treatments ?? []));
  const dentists = $derived(
    shown?.treatments.find((t) => String(t.id) === treatmentId)?.dentists ?? [],
  );
  const options = $derived(
    /** @type {{ date: string, time: string, lateNotice: boolean, dentists: any[] }[]} */ (
      shown?.slots?.options ?? []
    ),
  );
  const chosen = $derived(
    options.find((o) =>
      o.dentists.some((d) => slot === `${o.date}|${o.time}|${d.id}`),
    ),
  );
  // The server decides; the mark only warns before sending.

  const needsNotice = $derived(
    Boolean(chosen && (chosen.lateNotice || answer?.noticeSlot === slot)),
  );
  const uncertain = $derived(lost || Boolean(answer?.uncertain));

  // What to correct, by field. Choosing something clears its mark.
  let errors = $derived(
    /** @type {Record<string, string>} */ (answer?.fieldErrors ?? {}),
  );
  /** @type {HTMLFormElement | undefined} */
  let bookingEl = $state();

  /** @param {FormData} fields */
  function missing(fields) {
    /** @type {Record<string, string>} */
    const found = {};
    if (!chosen) found.slot = rejectionMessage || "Elegí un horario.";
    if (!channel) found.channel = "Elegí cómo lo pidió.";
    if (needsNotice && !fields.get("lateNoticeGiven")) {
      found.lateNotice =
        "Avisale al paciente y marcá la casilla para reservar.";
    }
    return found;
  }

  /** @param {string} field */
  function corrected(field) {
    errors = Object.fromEntries(
      Object.entries(errors).filter(([name]) => name !== field),
    );
  }

  async function focusProblem() {
    await tick();
    /** @type {HTMLElement | null | undefined} */ (
      bookingEl?.querySelector("input.is-invalid")
    )?.focus();
  }

  const moreHref = $derived.by(() => {
    const last = options.at(-1);
    if (!shown || !last) return "";
    const query = new URLSearchParams(
      Object.entries({
        ...shown.search,
        after: last.time,
        afterDate: last.date === shown.search.from ? "" : last.date,
      }).filter(([, value]) => value),
    );
    return `?${query}`;
  });

  /** Names the time that was sent: after a rejection it may leave the list. */
  let sent = "";
  let sentSlot = "";
  const keeping = createKeepingEnhance({
    onStart: () => {
      pending = true;
      lost = false;
      errors = {};
      sentSlot = slot;
      const dentist = chosen?.dentists.find((d) => slot.endsWith(`|${d.id}`));
      sent = chosen
        ? `${formatClinicDateLong(chosen.date)}, ${chosen.time}, con ${formatDentistDisplayName(dentist)}`
        : "";
    },
    onAnswer: async (result) => {
      const rejection = result.data;
      if (!rejection?.outdated) return;
      const reason = rejection.fieldErrors.slot.replace(/\.$/, "");
      rejectionMessage = `No se reservó ${sent}: ${reason}.`;
      if (slot === sentSlot) slot = "";
      try {
        await invalidateAll();
      } catch {
        // Do not offer the old list as a successfully refreshed alternative.
        filtersChanged = true;
      }
      errors = { slot: rejectionMessage };
    },
    onDone: async (wasLost) => {
      pending = false;
      lost = wasLost;
      await tick();
      if (alertEl) alertEl.focus();
      else await focusProblem();
    },
  });

  /** @type {import('$app/forms').SubmitFunction} */
  function submit(input) {
    const found = missing(input.formData);
    if (Object.keys(found).length === 0) return keeping(input);
    errors = found;
    input.cancel();
    focusProblem();
  }

  beforeNavigate(({ to, from, cancel }) => {
    if (to?.url.pathname !== from?.url.pathname) keeping.leave();
    // Another search could remove the form, and its answer would go unseen.
    else if (pending) cancel();
  });
</script>

<svelte:head>
  <title>Reservar turno para un paciente | Dental Clinic</title>
</svelte:head>

<div class="admin-page">
  <div class="admin-wrap">
    <div class="admin-page-head">
      <div class="admin-head-title">
        <h1>Reservar turno</h1>
        {#if shown}
          <p class="admin-head-meta">
            Para {shown.patientName}. Identidad confirmada hasta las
            {shown.identifiedUntil}.
          </p>
        {/if}
      </div>
      {#if shown}
        <div class="admin-head-actions">
          <a
            href="/reception/patients/{shown.id}"
            class="btn btn-outline-primary"
            data-sveltekit-preload-data="off"
          >
            Volver a sus turnos
          </a>
        </div>
      {/if}
    </div>

    <FrontDeskNote />

    {#if !identityGone && rejectionMessage && (!shown || shown.slotsError || !shown.slots || options.length === 0 || filtersChanged)}
      <div
        class="alert alert-danger"
        role="alert"
        tabindex="-1"
        bind:this={alertEl}
      >
        {rejectionMessage}
      </div>
    {/if}

    {#if !shown}
      <div class="admin-sheet">
        {#if identityGone}
          <IdentityNeeded expired={expired || answer?.unidentified} />
        {:else}
          <div class="alert alert-danger" role="alert">
            No pudimos cargar las prestaciones. Intentá de nuevo en unos
            segundos.
          </div>
          <button
            type="button"
            class="btn btn-outline-primary"
            onclick={() => invalidateAll()}
          >
            Reintentar
          </button>
        {/if}
      </div>
    {:else if shown.treatments.length === 0}
      <div class="admin-sheet">
        <EmptyState
          title="No hay prestaciones para reservar"
          message="Administración tiene que habilitar una prestación de reserva directa con al menos un profesional."
        />
      </div>
    {:else}
      <form
        method="GET"
        class="search admin-sheet"
        aria-label="Buscar horarios"
        data-sveltekit-keepfocus
        data-sveltekit-noscroll
        oninput={() => {
          filtersChanged = true;
          slot = "";
        }}
        onsubmit={async (event) => {
          const fields = new FormData(event.currentTarget);
          const sameSearch =
            !shown.search.after &&
            Object.entries(shown.search).every(
              ([name, value]) => name === "after" || fields.get(name) === value,
            );
          if (!sameSearch) return;
          // Navigating to the same URL would reuse the previous availability.
          event.preventDefault();
          filtersChanged = true;
          slot = "";
          const searchForm = event.currentTarget;
          try {
            await invalidateAll();
          } catch {
            // If client navigation fails, retry with the native GET.
            if (searchForm.isConnected) searchForm.submit();
            return;
          }
          const current = new FormData(searchForm);
          if (
            !searchForm.isConnected ||
            [...fields].some(([name, value]) => current.get(name) !== value)
          )
            return;
          filtersChanged = false;
          rejectionMessage = "";
          errors = {};
        }}
      >
        <div class="wide">
          <label for="treatmentId" class="form-label">Prestación</label>
          <select
            id="treatmentId"
            name="treatmentId"
            class="form-select"
            bind:value={treatmentId}
            disabled={pending}
            required
          >
            <option value="">Elegí una prestación</option>
            {#each specialties as specialty (specialty.id)}
              <optgroup label={specialty.name}>
                {#each specialty.items as item (item.id)}
                  <option value={String(item.id)}>
                    {item.name} ({item.durationMinutes} min)
                  </option>
                {/each}
              </optgroup>
            {/each}
          </select>
        </div>
        <div class="wide">
          <label for="dentistId" class="form-label">Profesional</label>
          <select
            id="dentistId"
            name="dentistId"
            class="form-select"
            disabled={pending}
          >
            <option value="">Cualquiera que la realice</option>
            {#each dentists as dentist (dentist.id)}
              <option
                value={String(dentist.id)}
                selected={shown.search.dentistId === String(dentist.id)}
              >
                {formatDentistDisplayName(dentist)}
              </option>
            {/each}
          </select>
        </div>
        <div>
          <label for="period" class="form-label">Franja</label>
          <select
            id="period"
            name="period"
            class="form-select"
            value={shown.search.period}
            disabled={pending}
          >
            <option value="">Cualquier horario</option>
            <option value="MORNING">Mañana, antes de las 13:00</option>
            <option value="AFTERNOON">Tarde, desde las 13:00</option>
          </select>
        </div>
        <div>
          <label for="from" class="form-label">Desde el día</label>
          <input
            id="from"
            name="from"
            type="date"
            class="form-control auth-input"
            min={shown.today}
            value={shown.search.from}
            disabled={pending}
            required
          />
        </div>
        <button
          type="submit"
          class="btn btn-outline-primary"
          disabled={pending}
        >
          Buscar horarios
        </button>
      </form>

      {#if uncertain}
        <div
          class="alert alert-warning"
          role="alert"
          tabindex="-1"
          bind:this={alertEl}
        >
          <p>
            No sabemos si el turno se guardó. Mirá sus próximos turnos antes de
            reservar otra vez.
          </p>
          <a
            href="/reception/patients/{shown.id}"
            class="btn btn-outline-primary"
            data-sveltekit-preload-data="off">Ver próximos turnos</a
          >
        </div>
      {/if}

      {#if filtersChanged}
        <p>Buscá horarios para los filtros elegidos.</p>
      {:else if shown.slotsError}
        <div class="alert alert-danger" role="alert">{shown.slotsError}</div>
      {:else if shown.slots && options.length === 0}
        <div class="admin-sheet">
          <EmptyState
            title="No hay horarios libres"
            message="Buscamos hasta el {formatClinicDateLong(
              shown.slots.searchedUntil,
            )}. Probá con otra franja, otro profesional u otra fecha."
          />
        </div>
      {:else if shown.slots && !uncertain}
        <form
          method="POST"
          class="admin-sheet"
          aria-label="Confirmar el turno"
          novalidate
          bind:this={bookingEl}
          use:enhance={submit}
        >
          <input
            type="hidden"
            name="treatmentId"
            value={shown.search.treatmentId}
          />
          <fieldset class="admin-choice-group" class:wrong={errors.slot}>
            <legend><h2>Primeros horarios libres</h2></legend>
            {#if errors.slot}
              <p id="slot-error" class="field-error">
                {errors.slot}{errors.slot === rejectionMessage && !chosen
                  ? " Elegí otro horario."
                  : ""}
              </p>
            {/if}
            <ul class="options">
              {#each options as option (`${option.date}|${option.time}`)}
                <li>
                  <p id="at-{option.date}-{option.time}">
                    <strong>{formatClinicDateLong(option.date)}</strong>
                    <span class="range"
                      >{formatTimeRange(
                        option.time,
                        shown.slots.durationMinutes,
                      )}</span
                    >
                  </p>
                  <div
                    role="group"
                    aria-labelledby="at-{option.date}-{option.time}"
                  >
                    {#each option.dentists as dentist (dentist.id)}
                      <label class="admin-choice">
                        <input
                          type="radio"
                          class="form-check-input"
                          name="slot"
                          class:is-invalid={Boolean(errors.slot)}
                          aria-describedby={errors.slot
                            ? "slot-error"
                            : undefined}
                          onchange={() => {
                            corrected("slot");
                            rejectionMessage = "";
                          }}
                          value="{option.date}|{option.time}|{dentist.id}"
                          bind:group={slot}
                          required
                        />
                        {formatDentistDisplayName(dentist)}
                      </label>
                    {/each}
                  </div>
                </li>
              {/each}
            </ul>
            <a
              href={moreHref}
              aria-disabled={pending ? "true" : undefined}
              class="btn btn-outline-primary"
              data-sveltekit-noscroll
              data-sveltekit-preload-data="off">Ver más horarios</a
            >
          </fieldset>

          <fieldset
            class="admin-choice-group channel"
            class:wrong={errors.channel}
          >
            <legend>¿Cómo lo pidió el paciente?</legend>
            {#if errors.channel}
              <p id="channel-error" class="field-error">{errors.channel}</p>
            {/if}
            <label class="admin-choice">
              <input
                type="radio"
                class="form-check-input"
                name="channel"
                value="PHONE"
                bind:group={channel}
                class:is-invalid={Boolean(errors.channel)}
                aria-describedby={errors.channel ? "channel-error" : undefined}
                onchange={() => corrected("channel")}
                required
              />
              Por teléfono
            </label>
            <label class="admin-choice">
              <input
                type="radio"
                class="form-check-input"
                name="channel"
                value="COUNTER"
                bind:group={channel}
                class:is-invalid={Boolean(errors.channel)}
                aria-describedby={errors.channel ? "channel-error" : undefined}
                onchange={() => corrected("channel")}
                required
              />
              En el mostrador
            </label>
          </fieldset>

          {#if needsNotice}
            <div class="alert alert-warning" class:wrong={errors.lateNotice}>
              <p>
                Faltan menos de 60 minutos para ese turno. Después de
                reservarlo, solo administración podrá cambiarlo o cancelarlo.
              </p>
              {#if errors.lateNotice}
                <p id="lateNotice-error" class="field-error">
                  {errors.lateNotice}
                </p>
              {/if}
              <label class="admin-choice">
                <input
                  type="checkbox"
                  class="form-check-input"
                  name="lateNoticeGiven"
                  class:is-invalid={Boolean(errors.lateNotice)}
                  aria-invalid={errors.lateNotice ? "true" : undefined}
                  aria-describedby={errors.lateNotice
                    ? "lateNotice-error"
                    : undefined}
                  onchange={() => corrected("lateNotice")}
                  required
                />
                Ya se lo avisé al paciente
              </label>
            </div>
          {/if}

          <button type="submit" class="btn auth-btn-primary" disabled={pending}>
            {pending ? "Reservando..." : "Reservar turno"}
          </button>
        </form>
      {/if}
    {/if}
  </div>
</div>

<style>
  .search {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    align-items: end;
    gap: var(--s-4);
    margin-bottom: var(--s-4);
  }

  .search .wide {
    grid-column: span 2;
  }

  .search button {
    justify-self: start;
  }

  /* As tall as the selects beside it. */
  .search input {
    min-height: 0;
    height: var(--h-control);
    padding-block: 0;
    border-width: var(--b-1);
  }

  fieldset .btn {
    display: inline-flex;
    align-items: center;
  }

  h2 {
    margin: 0;
    color: var(--ink);
    font-size: var(--fs-4);
    font-weight: 800;
  }

  .options {
    margin: 0 0 var(--s-3);
    padding: 0;
    list-style: none;
  }

  .options li {
    display: grid;
    grid-template-columns: 16rem minmax(0, 1fr);
    align-items: center;
    gap: var(--s-1) var(--s-4);
    padding-block: var(--s-3);
  }

  .options li + li {
    border-top: var(--b-1) solid var(--line);
  }

  .options p {
    display: grid;
    margin: 0;
    color: var(--ink);
  }

  .range {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .options [role="group"],
  .channel {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--s-5);
  }

  .admin-choice {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .channel {
    margin-top: var(--s-5);
  }

  .channel .field-error {
    flex-basis: 100%;
    margin-top: 0;
  }

  /* The frame shows which group to correct; the message says how. */
  fieldset.wrong {
    padding: var(--s-4);
    border: var(--b-3) solid var(--danger);
    border-radius: var(--r-2);
  }

  .alert.wrong {
    border-color: var(--danger);
  }

  .admin-choice .form-check-input.is-invalid {
    border-color: var(--danger);
  }

  .channel legend {
    color: var(--ink);
    font-weight: 800;
  }

  @media (max-width: 48rem) {
    .search,
    .options li {
      grid-template-columns: minmax(0, 1fr);
    }

    .search .wide {
      grid-column: auto;
    }
  }
</style>
