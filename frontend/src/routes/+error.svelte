<script>
  import { page } from "$app/state";

  // design.md §6.4: tarjeta central con título, explicación y salida clara
  /** @type {Record<number, string>} */
  const STATUS_TITLES = {
    403: "Acceso denegado",
    404: "Página no encontrada",
    500: "Error interno del servidor",
    503: "Servicio temporalmente no disponible",
  };

  // Mensajes por defecto de SvelteKit en inglés: se sustituyen por texto propio
  // para que la vista nunca filtre texto interno o sin traducir (design.md §6.4).
  const KIT_DEFAULT_MESSAGES = new Set([
    "Not Found",
    "Forbidden",
    "Internal Server Error",
  ]);

  /** @type {Record<number, string>} */
  const FALLBACK_MESSAGES = {
    403: "No tenés permisos para acceder a este contenido.",
    404: "La página que buscás no existe o fue movida.",
    503: "El servicio no está disponible temporalmente. Tu sesión se conserva; intentá nuevamente en unos segundos.",
  };

  const GENERIC_500_MESSAGE =
    "Ha ocurrido un error inesperado. Intentá nuevamente más tarde.";

  const status = $derived(page.status);
  const title = $derived(STATUS_TITLES[status] || "Ha ocurrido un error");

  // Regla anti-fuga: 503 usa su aviso estático de caída temporal; otros 5xx
  // muestran el texto genérico; los 4xx pueden mostrar el mensaje si no es default.
  const message = $derived(
    status === 503
      ? FALLBACK_MESSAGES[503]
      : status >= 500
        ? GENERIC_500_MESSAGE
        : page.error?.message && !KIT_DEFAULT_MESSAGES.has(page.error.message)
          ? page.error.message
          : (FALLBACK_MESSAGES[status] ?? GENERIC_500_MESSAGE),
  );

  const retryHref = $derived(`${page.url.pathname}${page.url.search}`);

  /** Reintenta la carga actual (sin JS recarga el mismo URL vía href). */
  function retry(/** @type {MouseEvent} */ event) {
    event.preventDefault();
    window.location.reload();
  }

  /** Vuelve atrás con historial; sin historial (o sin JS, vía href) cae al inicio. */
  function goBack(/** @type {MouseEvent} */ event) {
    event.preventDefault();
    if (window.history.length > 1) {
      window.history.back();
    } else {
      window.location.assign("/");
    }
  }
</script>

<svelte:head>
  <title>{title} | Dental Clinic</title>
</svelte:head>

<div class="main-content error-page">
  <div class="error-container">
    <div class="error-card">
      <span class="error-code">Error {status}</span>
      <div class="error-image">
        <img
          src="/assets/404Error.webp"
          alt=""
          class="error-img"
          width="250"
          height="115"
          loading="lazy"
        />
      </div>
      <h1 class="error-title">{title}</h1>
      <div class="error-title-rule" aria-hidden="true"></div>
      <p class="error-message">{message}</p>
      <div class="error-actions">
        {#if status === 503}
          <a href={retryHref} class="error-btn-primary" onclick={retry}>
            Reintentar
          </a>
          <a href="/" class="error-btn-secondary">Volver al inicio</a>
        {:else}
          <a href="/" class="error-btn-primary">Volver al inicio</a>
          <a href="/" class="error-btn-secondary" onclick={goBack}>
            Volver atrás
          </a>
        {/if}
      </div>
      <div class="error-help">
        <p>
          Si el problema persiste, verificá tu sesión o volvé a intentarlo más
          tarde.
        </p>
      </div>
    </div>
  </div>
</div>
