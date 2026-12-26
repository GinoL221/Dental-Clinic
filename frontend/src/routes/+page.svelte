<script>
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import {
    formatBookingDateLong,
    getTimeSlotsForDate,
    getUpcomingWeekdays,
    toIsoDate,
    validateBookingDate,
  } from "#lib/utils/landingBooking.js";

  let { data } = $props();

  const origin = $derived(page.url.origin);
  const canonicalUrl = $derived(`${origin}/`);
  const ogImageUrl = $derived(`${origin}/assets/og-preview.png`);
  const metaDescription =
    "Dental Clinic — Pedí tu turno odontológico online de lunes a viernes, de 8 a 18. Proyecto full-stack con Spring Boot 4 (Java 21), SvelteKit 3 y MySQL.";
  const ogTitle = "Dental Clinic — Pedí tu turno odontológico online";
  const ogDescription =
    "Pedí tu turno de lunes a viernes de 8 a 18 sin llamar por teléfono. Sistema full-stack con Spring Boot 4, SvelteKit 3, MySQL y control de acceso por rol.";

  const now = new Date();
  const todayIso = toIsoDate(now);
  const upcomingDays = getUpcomingWeekdays(now, 4);

  let selectedOption = $state(upcomingDays[0]?.value ?? "otro");
  let customDate = $state("");
  let selectedTime = $state("");
  let dateError = $state("");

  const activeDate = $derived(
    selectedOption === "otro" ? customDate : selectedOption,
  );
  const availableSlots = $derived(getTimeSlotsForDate(activeDate || todayIso));

  $effect(() => {
    if (availableSlots.length > 0 && !availableSlots.includes(selectedTime)) {
      selectedTime = availableSlots[0];
    }
  });

  /** @type {HTMLDialogElement | null} */
  let bookingDialog = $state(null);

  const chosenDateLabel = $derived(formatBookingDateLong(activeDate));
  const bookingRedirect = $derived(
    activeDate && selectedTime
      ? `/appointments/add?date=${encodeURIComponent(activeDate)}&time=${encodeURIComponent(selectedTime)}`
      : "/appointments/add",
  );
  const loginWithRedirectHref = $derived(
    `/login?redirectTo=${encodeURIComponent(bookingRedirect)}`,
  );

  /** @param {SubmitEvent} event */
  function handleBookingSubmit(event) {
    event.preventDefault();
    const err = validateBookingDate(activeDate);
    dateError = err;
    if (err) {
      if (selectedOption === "otro") {
        document.getElementById("landing-other-date")?.focus();
      }
      return;
    }

    if (data?.user?.email) {
      void goto(bookingRedirect);
      return;
    }

    if (bookingDialog && typeof bookingDialog.showModal === "function") {
      bookingDialog.showModal();
    } else {
      void goto(loginWithRedirectHref);
    }
  }

  function closeBookingDialog() {
    if (bookingDialog?.open) {
      bookingDialog.close();
    }
  }

  const demoAccounts = [
    {
      key: "admin",
      role: "ADMIN",
      title: "Administración",
      scope: "Acceso completo al sistema",
      email: "admin@dentalclinic.com",
      pass: "admin123",
    },
    {
      key: "dentist",
      role: "DENTIST",
      title: "Dra. María González",
      scope: "Agenda y turnos",
      email: "maria.gonzalez@dentalclinic.com",
      pass: "maria123",
    },
    {
      key: "patient",
      role: "PATIENT",
      title: "Juan Pérez",
      scope: "Consulta y reserva de turnos",
      email: "juan.perez@email.com",
      pass: "juan123",
    },
  ];

  let copiedKey = $state("");
  /** @type {ReturnType<typeof setTimeout> | null} */
  let copyTimer = null;

  /**
   * @param {string} value
   * @param {string} key
   */
  async function copyCredential(value, key) {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(value);
      copiedKey = key;
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copiedKey = "";
      }, 2000);
    } catch {
      copiedKey = "";
    }
  }
</script>

<svelte:head>
  <title>Dental Clinic · Sacá tu turno</title>
  <meta name="description" content={metaDescription} />
  <link rel="canonical" href={canonicalUrl} />

  <meta property="og:type" content="website" />
  <meta property="og:locale" content="es_AR" />
  <meta property="og:site_name" content="Dental Clinic" />
  <meta property="og:title" content={ogTitle} />
  <meta property="og:description" content={ogDescription} />
  <meta property="og:url" content={canonicalUrl} />
  <meta property="og:image" content={ogImageUrl} />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta
    property="og:image:alt"
    content="Dental Clinic — Pedí tu turno odontológico online"
  />

  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content={ogTitle} />
  <meta name="twitter:description" content={ogDescription} />
  <meta name="twitter:image" content={ogImageUrl} />
</svelte:head>

<div class="poster-landing">
  <!-- Hero «Afiche de escuela» -->
  <section class="poster-hero" id="inicio" aria-labelledby="poster-headline">
    <div class="poster-wrap poster-hero-in">
      <h1 id="poster-headline">Decí<br />aaa.</h1>
      <p class="poster-say">
        Y sacá tu turno desde acá, sin llamar por teléfono.
      </p>

      <!-- Ilustración unificada con la silueta exacta del logo -->
      <svg class="poster-hero-art" viewBox="590 50 850 850" aria-hidden="true">
        <circle cx="1010" cy="470" r="420" class="art-circle" />
        <g transform="translate(682 88) scale(.76)">
          <path
            class="art-tooth-outline"
            d="M450 83C410 83 375 68 340 52C290 30 240 20 190 22C90 24 28 105 28 225C28 320 42 385 68 455C100 545 105 640 130 715C160 820 180 928 248 928C300 928 305 860 312 790C325 650 345 570 432 570C515 570 535 650 548 760C560 860 572 928 608 928C680 928 712 825 732 725C752 620 760 550 785 465C815 370 830 320 830 220C830 100 765 22 665 22C615 22 575 35 530 55C500 68 485 83 450 83Z"
            stroke-width="41"
            stroke-linejoin="round"
          />
          <path
            class="art-tooth-smile"
            d="M165 272C230 355 330 396 430 396C530 396 630 355 690 272"
            fill="none"
            stroke-width="41"
            stroke-linecap="round"
          />
        </g>
        <g transform="translate(1300 185) rotate(24)" class="art-brush">
          <rect
            x="-20"
            y="0"
            width="40"
            height="600"
            rx="20"
            class="art-brush-handle"
          />
          <rect
            x="-62"
            y="6"
            width="46"
            height="150"
            rx="10"
            class="art-brush-head"
            stroke-width="10"
          />
          <path d="M-62 44H-20M-62 80H-20M-62 116H-20" stroke-width="8" />
        </g>
      </svg>

      <form
        class="poster-picker"
        id="turno"
        onsubmit={handleBookingSubmit}
        novalidate
      >
        <fieldset
          class="poster-days-group"
          aria-describedby={dateError ? "landing-day-error" : undefined}
        >
          <legend>¿Qué día te queda bien?</legend>
          <div class="poster-days">
            {#each upcomingDays as day (day.value)}
              <label class="poster-day">
                <input
                  type="radio"
                  name="dia"
                  value={day.value}
                  checked={selectedOption === day.value}
                  onchange={() => {
                    selectedOption = day.value;
                    dateError = "";
                  }}
                />
                <span>{day.label}</span>
              </label>
            {/each}
            <label class="poster-day">
              <input
                type="radio"
                name="dia"
                value="otro"
                checked={selectedOption === "otro"}
                onchange={() => {
                  selectedOption = "otro";
                  dateError = "";
                }}
              />
              <span>Otro día</span>
            </label>
          </div>
        </fieldset>

        <div class="poster-field">
          <label for="landing-time">¿A qué hora?</label>
          <select
            class="form-select poster-select"
            id="landing-time"
            bind:value={selectedTime}
          >
            {#each availableSlots as slot (slot)}
              <option value={slot}>{slot}</option>
            {/each}
          </select>
        </div>

        <button class="btn btn-primary poster-submit" type="submit">
          Pedir turno
        </button>

        {#if selectedOption === "otro"}
          <div class="poster-field poster-other-date">
            <label for="landing-other-date">Elegí la fecha</label>
            <input
              class="form-control"
              class:is-invalid={Boolean(dateError)}
              type="date"
              id="landing-other-date"
              min={todayIso}
              bind:value={customDate}
              aria-invalid={dateError ? "true" : "false"}
              aria-describedby={dateError ? "landing-day-error" : undefined}
              onchange={() => {
                dateError = validateBookingDate(customDate);
              }}
            />
          </div>
        {/if}

        {#if dateError}
          <p class="poster-date-error" id="landing-day-error" role="alert">
            <i class="bi bi-exclamation-triangle-fill" aria-hidden="true"></i>
            <span>{dateError}</span>
          </p>
        {/if}
      </form>

      <p class="poster-foot-note">
        Atendemos de lunes a viernes, de 8 a 18. Confirmamos el horario al
        reservar.
      </p>
    </div>
  </section>

  <!-- Cómo sacar tu turno -->
  <section class="poster-band" id="atencion" aria-labelledby="t-atencion">
    <div class="poster-wrap">
      <h2 id="t-atencion">Cómo sacar tu turno</h2>
      <div class="poster-care">
        <ol class="poster-steps">
          <li>
            <div>
              <h3>Creá tu cuenta</h3>
              <p>
                Con tu nombre, email, DNI y dirección. Si ya tenés una, ingresá.
              </p>
            </div>
          </li>
          <li>
            <div>
              <h3>Elegí odontólogo, día y hora</h3>
              <p>
                Si ese horario ya está ocupado, te avisamos para que elijas
                otro.
              </p>
            </div>
          </li>
          <li>
            <div>
              <h3>Miralo en «Mis turnos»</h3>
              <p>Ahí quedan la fecha, la hora y con quién te atendés.</p>
            </div>
          </li>
        </ol>

        <div class="poster-hours">
          <p><strong>Lunes a viernes, de 8 a 18.</strong></p>
          <p>Sábados y domingos no damos turnos.</p>
          <p>
            Para reprogramar o cancelar un turno que ya sacaste, comunicate con
            la clínica.
          </p>
        </div>
      </div>
    </div>
  </section>

  <!-- Odontólogos -->
  <section
    class="poster-band poster-team"
    id="odontologos"
    aria-labelledby="t-odon"
  >
    <div class="poster-wrap poster-team-grid">
      <div>
        <h2 id="t-odon">Vos elegís quién te mira la boca.</h2>
        <p>
          {#if data?.user?.email}
            Consultá el directorio de odontólogos y sus especialidades antes de
            reservar.
          {:else}
            La lista de odontólogos se ve con tu cuenta. Elegís uno al reservar.
          {/if}
        </p>
        <div class="poster-actions">
          {#if data?.user?.email}
            <a class="btn btn-primary poster-btn-lg" href="/dentists">
              Ver odontólogos
            </a>
            <a
              class="btn btn-outline-primary poster-btn-lg"
              href="/appointments/add"
            >
              Programar turno
            </a>
          {:else}
            <a
              class="btn btn-primary poster-btn-lg"
              href="/login?redirectTo=%2Fdentists"
            >
              Ingresar para verlos
            </a>
            <a
              class="btn btn-outline-primary poster-btn-lg"
              href="/users/register"
            >
              Crear cuenta
            </a>
          {/if}
        </div>
      </div>

      <!-- Espejo dental geométrico (no compite con la muela del hero/logo) -->
      <svg class="poster-team-art" viewBox="0 0 260 260" aria-hidden="true">
        <line
          x1="149"
          y1="141"
          x2="226"
          y2="218"
          class="mirror-stroke"
          stroke-width="18"
          stroke-linecap="round"
        />
        <circle
          cx="104"
          cy="96"
          r="68"
          class="mirror-glass"
          stroke-width="13"
        />
        <path
          d="M68 84A40 40 0 0 1 116 56"
          fill="none"
          class="mirror-glint"
          stroke-width="13"
          stroke-linecap="round"
        />
        <path
          d="M204 42v24M192 54h24"
          fill="none"
          class="mirror-spark"
          stroke-width="9"
          stroke-linecap="round"
        />
      </svg>
    </div>
  </section>

  <!-- Cierre -->
  <section class="poster-band poster-closing" aria-labelledby="t-cierre">
    <div class="poster-wrap">
      <h2 id="t-cierre">Tu boca<br />no se revisa sola.</h2>
      <a class="btn btn-primary poster-btn-lg" href="#turno">
        Elegir día y hora
      </a>
    </div>
  </section>

  <!-- Sección técnica / evaluadores (separada del recorrido del paciente) -->
  <section class="poster-project" id="proyecto" aria-labelledby="t-proy">
    <div class="poster-wrap">
      <h2 id="t-proy">Sobre este proyecto</h2>
      <p class="poster-project-lead">
        Esta parte es para quien evalúa el código, no para pacientes. Dental
        Clinic es un proyecto de portafolio: un sistema de gestión odontológica
        full-stack, con datos de prueba.
      </p>

      <div class="poster-project-grid">
        <div class="poster-project-card">
          <h3>Qué mirar</h3>
          <ul class="poster-facts">
            <li>
              Spring Boot 4 y Java 21 en el backend; SvelteKit 3 en el frontend.
            </li>
            <li>Autenticación JWT en cookies <code>httpOnly</code>.</li>
            <li>Permisos por rol y propiedad en el backend (anti-IDOR).</li>
            <li>
              Migraciones con Flyway y choque de turnos impedido por restricción
              única.
            </li>
            <li>Límite de intentos en los endpoints de autenticación.</li>
          </ul>
          <div class="poster-actions">
            <a
              class="btn btn-outline-primary"
              href="https://github.com/GinoL221/Dental-Clinic"
              target="_blank"
              rel="noopener noreferrer"
            >
              <i class="bi bi-github" aria-hidden="true"></i>
              Ver en GitHub
            </a>
          </div>
        </div>

        <div class="poster-project-card access-panel demo-credentials-card">
          <h3>Accesos de demo</h3>
          {#if data?.demoMode}
            <p class="poster-demo-intro">
              Cuentas de prueba activas para explorar cada rol en el sistema.
            </p>
            <span class="visually-hidden" aria-live="polite">
              {copiedKey ? "Credencial copiada al portapapeles." : ""}
            </span>

            <ul class="poster-demo-list">
              {#each demoAccounts as account (account.key)}
                <li class="poster-demo-row">
                  <div>
                    <span class="poster-demo-role">{account.role}</span>
                    <div class="poster-demo-title">{account.title}</div>
                    <div class="poster-demo-scope">{account.scope}</div>
                  </div>
                  <dl class="poster-demo-creds role-creds">
                    <div>
                      <dt>Email</dt>
                      <dd class="poster-cred-line">
                        <span>{account.email}</span>
                        <button
                          type="button"
                          class="btn-copy-cred"
                          aria-label={`Copiar email de ${account.title}`}
                          onclick={() =>
                            copyCredential(
                              account.email,
                              `${account.key}-email`,
                            )}
                        >
                          <i
                            class={copiedKey === `${account.key}-email`
                              ? "bi bi-check2"
                              : "bi bi-clipboard"}
                            aria-hidden="true"
                          ></i>
                        </button>
                      </dd>
                    </div>
                    <div>
                      <dt>Contraseña</dt>
                      <dd class="poster-cred-line">
                        <span>{account.pass}</span>
                        <button
                          type="button"
                          class="btn-copy-cred"
                          aria-label={`Copiar contraseña de ${account.title}`}
                          onclick={() =>
                            copyCredential(account.pass, `${account.key}-pass`)}
                        >
                          <i
                            class={copiedKey === `${account.key}-pass`
                              ? "bi bi-check2"
                              : "bi bi-clipboard"}
                            aria-hidden="true"
                          ></i>
                        </button>
                      </dd>
                    </div>
                  </dl>
                </li>
              {/each}
            </ul>

            <div class="poster-actions">
              <a class="btn btn-primary" href="/login">Ingresar a la demo</a>
            </div>
          {:else}
            <p class="poster-demo-intro">
              El modo demo no está activado en esta instancia. Podés ingresar
              con tu cuenta o crear una cuenta de paciente.
            </p>
            <div class="poster-actions">
              <a class="btn btn-primary" href="/login">Ingresar</a>
              <a class="btn btn-outline-primary" href="/users/register">
                Crear cuenta
              </a>
            </div>
          {/if}
        </div>
      </div>
    </div>
  </section>

  <!-- Diálogo nativo para invitados al pedir turno -->
  <dialog
    bind:this={bookingDialog}
    class="poster-dlg"
    aria-labelledby="booking-dlg-title"
    aria-describedby="booking-dlg-desc"
  >
    <h2 id="booking-dlg-title">Ingresá para confirmar</h2>
    <p id="booking-dlg-desc">
      Elegiste el <strong>{chosenDateLabel}</strong> a las
      <strong>{selectedTime}</strong>. Ingresá o creá tu cuenta para elegir
      odontólogo y confirmar el turno.
    </p>
    <div class="poster-dlg-actions">
      <button
        type="button"
        class="btn btn-outline-primary"
        onclick={closeBookingDialog}
      >
        Cancelar
      </button>
      <a class="btn btn-outline-primary" href="/users/register">
        Crear cuenta
      </a>
      <a class="btn btn-primary" href={loginWithRedirectHref}>Ingresar</a>
    </div>
  </dialog>
</div>
