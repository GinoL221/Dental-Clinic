<script>
  import "bootstrap/dist/css/bootstrap.min.css";
  import "bootstrap-icons/font/bootstrap-icons.css";
  import "../app.css";
  import { onMount } from "svelte";
  import { afterNavigate } from "$app/navigation";
  import { page } from "$app/state";
  import BrandLogo from "#lib/components/BrandLogo.svelte";

  let { data, children } = $props();
  const user = $derived(data?.user);
  const pathname = $derived(page.url.pathname);

  onMount(() => {
    void import("bootstrap/dist/js/bootstrap.bundle.min.js");
  });

  /** @type {HTMLButtonElement | null} */
  let menuToggler = $state(null);

  // Client-side navigation keeps the header mounted, so the compact menu would
  // stay open over the new page. Clicking the toggler reuses Bootstrap's state.
  afterNavigate(() => {
    if (menuToggler?.getAttribute("aria-expanded") === "true") {
      menuToggler.click();
    }
  });
</script>

<header>
  <a href="#main-content" class="skip-link visually-hidden-focusable">
    Saltar al contenido principal
  </a>
  <nav class="navbar navbar-expand-lg sticky-top" aria-label="Principal">
    <div class="container-fluid">
      <a class="navbar-brand" href="/" aria-label="Dental Clinic, inicio">
        <BrandLogo variant="full" decorative={true} />
      </a>
      <button
        bind:this={menuToggler}
        class="navbar-toggler"
        type="button"
        data-bs-toggle="collapse"
        data-bs-target="#navbarSupportedContent"
        aria-controls="navbarSupportedContent"
        aria-expanded="false"
        aria-label="Abrir menú de navegación"
      >
        <span class="navbar-toggler-icon"></span>
      </button>
      <div class="collapse navbar-collapse" id="navbarSupportedContent">
        {#if user && user.email}
          <ul class="navbar-nav mx-lg-auto mb-2 mb-lg-0">
            {#if user.role === "PATIENT"}
              <li class="nav-item">
                <a
                  class="nav-link"
                  href="/"
                  aria-current={pathname === "/" ? "page" : undefined}
                >
                  Inicio
                </a>
              </li>
              <li class="nav-item">
                <a
                  class="nav-link"
                  href="/appointments"
                  aria-current={pathname === "/appointments"
                    ? "page"
                    : undefined}
                >
                  Mis turnos
                </a>
              </li>
              <li class="nav-item">
                <a
                  class="nav-link"
                  href="/dentists"
                  aria-current={pathname === "/dentists" ? "page" : undefined}
                >
                  Odontólogos
                </a>
              </li>
              <li class="nav-item">
                <a
                  class="nav-link nav-book"
                  href="/appointments/add"
                  aria-current={pathname === "/appointments/add"
                    ? "page"
                    : undefined}
                >
                  Pedir turno
                </a>
              </li>
            {:else if user.role === "DENTIST"}
              <li class="nav-item">
                <a
                  class="nav-link"
                  href="/"
                  aria-current={pathname === "/" ? "page" : undefined}
                >
                  Hoy
                </a>
              </li>
              <li class="nav-item">
                <a
                  class="nav-link"
                  href="/appointments"
                  aria-current={pathname === "/appointments"
                    ? "page"
                    : undefined}
                >
                  Agenda
                </a>
              </li>
              <li class="nav-item">
                <a
                  class="nav-link"
                  href="/patients"
                  aria-current={pathname.startsWith("/patients")
                    ? "page"
                    : undefined}
                >
                  Pacientes
                </a>
              </li>
              <li class="nav-item">
                <a
                  class="nav-link nav-book"
                  href="/appointments/add"
                  aria-current={pathname === "/appointments/add"
                    ? "page"
                    : undefined}
                >
                  Programar turno
                </a>
              </li>
            {:else}
              {#if user.role === "ADMIN"}
                <li class="nav-item">
                  <a
                    class="nav-link"
                    href="/dashboard"
                    aria-current={pathname === "/dashboard"
                      ? "page"
                      : undefined}
                  >
                    <i class="bi bi-speedometer2 me-1" aria-hidden="true"
                    ></i>Dashboard
                  </a>
                </li>

                <li class="nav-item dropdown">
                  <button
                    type="button"
                    class="nav-link dropdown-toggle"
                    class:is-active={pathname.startsWith("/patients")}
                    data-bs-toggle="dropdown"
                    aria-expanded="false"
                  >
                    Pacientes
                  </button>
                  <ul class="dropdown-menu">
                    <li>
                      <a
                        class="dropdown-item"
                        href="/patients"
                        aria-current={pathname === "/patients"
                          ? "page"
                          : undefined}>Listar pacientes</a
                      >
                    </li>
                    <li>
                      <a
                        class="dropdown-item"
                        href="/patients/add"
                        aria-current={pathname === "/patients/add"
                          ? "page"
                          : undefined}>Agregar paciente</a
                      >
                    </li>
                  </ul>
                </li>

                <li class="nav-item dropdown">
                  <button
                    type="button"
                    class="nav-link dropdown-toggle"
                    class:is-active={pathname.startsWith("/dentists")}
                    data-bs-toggle="dropdown"
                    aria-expanded="false"
                  >
                    Odontólogos
                  </button>
                  <ul class="dropdown-menu">
                    <li>
                      <a
                        class="dropdown-item"
                        href="/dentists"
                        aria-current={pathname === "/dentists"
                          ? "page"
                          : undefined}>Listar odontólogos</a
                      >
                    </li>
                    <li>
                      <a
                        class="dropdown-item"
                        href="/dentists/add"
                        aria-current={pathname === "/dentists/add"
                          ? "page"
                          : undefined}>Agregar odontólogo</a
                      >
                    </li>
                  </ul>
                </li>
              {:else}
                <li class="nav-item">
                  <a
                    class="nav-link"
                    href="/dentists"
                    aria-current={pathname.startsWith("/dentists")
                      ? "page"
                      : undefined}>Odontólogos</a
                  >
                </li>
              {/if}

              <li class="nav-item dropdown">
                <button
                  type="button"
                  class="nav-link dropdown-toggle"
                  class:is-active={pathname.startsWith("/appointments")}
                  data-bs-toggle="dropdown"
                  aria-expanded="false"
                >
                  Turnos
                </button>
                <ul class="dropdown-menu">
                  <li>
                    <a
                      class="dropdown-item"
                      href="/appointments"
                      aria-current={pathname === "/appointments"
                        ? "page"
                        : undefined}
                    >
                      Listar turnos
                    </a>
                  </li>
                  <li>
                    <a
                      class="dropdown-item"
                      href="/appointments/add"
                      aria-current={pathname === "/appointments/add"
                        ? "page"
                        : undefined}>Programar turno</a
                    >
                  </li>
                </ul>
              </li>
            {/if}
          </ul>
          <ul class="navbar-nav">
            <li class="nav-item dropdown user-dropdown">
              <button
                type="button"
                class="nav-link dropdown-toggle d-flex align-items-center"
                data-bs-toggle="dropdown"
                aria-expanded="false"
              >
                <i class="bi bi-person-circle me-2" aria-hidden="true"></i>
                Bienvenido/a, {user.firstName}
              </button>
              <ul class="dropdown-menu dropdown-menu-end">
                <li>
                  <span class="dropdown-header">{user.email}</span>
                </li>
                <li>
                  <span class="dropdown-item-text small user-dropdown-role">
                    {#if user.role === "ADMIN"}
                      Administrador
                    {:else if user.role === "DENTIST"}
                      Odontólogo
                    {:else if user.role === "PATIENT"}
                      Paciente
                    {:else}
                      {user.role}
                    {/if}
                  </span>
                </li>
                <li>
                  <hr class="dropdown-divider" />
                </li>
                {#if user.role === "PATIENT" && user.id}
                  <li>
                    <a
                      class="dropdown-item"
                      href={`/patients/edit/${user.id}`}
                      aria-current={pathname === `/patients/edit/${user.id}`
                        ? "page"
                        : undefined}
                    >
                      <i class="bi bi-person-lines-fill me-2" aria-hidden="true"
                      ></i>Mi perfil
                    </a>
                  </li>
                {:else if user.role === "DENTIST" && user.id}
                  <li>
                    <a
                      class="dropdown-item"
                      href={`/dentists/edit/${user.id}`}
                      aria-current={pathname === `/dentists/edit/${user.id}`
                        ? "page"
                        : undefined}
                    >
                      <i class="bi bi-person-lines-fill me-2" aria-hidden="true"
                      ></i>Mi perfil
                    </a>
                  </li>
                {/if}
                <li>
                  <a
                    class="dropdown-item"
                    href="/users/change-password"
                    aria-current={pathname === "/users/change-password"
                      ? "page"
                      : undefined}
                  >
                    <i class="bi bi-key me-2" aria-hidden="true"></i>Cambiar
                    contraseña
                  </a>
                </li>
                <li>
                  <hr class="dropdown-divider" />
                </li>
                <li>
                  <form action="/users/logout" method="POST" class="d-inline">
                    <button type="submit" class="dropdown-item">
                      <i class="bi bi-box-arrow-right me-2" aria-hidden="true"
                      ></i>Cerrar Sesión
                    </button>
                  </form>
                </li>
              </ul>
            </li>
          </ul>
        {:else}
          <ul class="navbar-nav ms-auto">
            <li class="nav-item d-flex gap-2">
              <a
                href="/login"
                class="btn btn-primary"
                aria-current={pathname === "/login" ? "page" : undefined}
                >Ingresar</a
              >
              <a
                href="/users/register"
                class="btn btn-outline-primary"
                aria-current={pathname === "/users/register"
                  ? "page"
                  : undefined}>Registrarse</a
              >
            </li>
          </ul>
        {/if}
      </div>
    </div>
  </nav>
</header>

<main id="main-content" class="flex-shrink-0">
  {#if data?.backendUnavailable && page.status !== 503}
    <div class="container mt-3 mb-0">
      <div
        class="alert alert-warning d-flex align-items-center justify-content-between flex-wrap gap-2 mb-0"
        role="alert"
      >
        <span>
          <i class="bi bi-exclamation-triangle me-2" aria-hidden="true"></i>
          No pudimos conectar con el servidor. Tu sesión se conserva; intentá recargar
          en unos segundos.
        </span>
        <a
          href={`${page.url.pathname}${page.url.search}`}
          class="btn btn-sm btn-outline-dark"
          onclick={(event) => {
            event.preventDefault();
            window.location.reload();
          }}
        >
          Reintentar
        </a>
      </div>
    </div>
  {/if}
  {@render children()}
</main>

<footer class="mt-auto">
  <div class="container py-0 px-3">
    <div class="d-flex justify-content-between align-items-center flex-wrap">
      <div class="footer-logo">
        <BrandLogo variant="full" label="Dental Clinic" />
      </div>
      <div class="footer-text">
        <span
          >&copy; {new Date().getFullYear()} Dental Clinic. Todos los derechos reservados.</span
        >
      </div>
    </div>
  </div>
</footer>
