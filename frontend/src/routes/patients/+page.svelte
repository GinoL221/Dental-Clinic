<script>
  import { onDestroy, tick } from "svelte";
  import { enhance } from "$app/forms";
  import { beforeNavigate } from "$app/navigation";
  import TemporaryPasswordPanel from "#lib/components/TemporaryPasswordPanel.svelte";
  import { UNCONFIRMED_RESET_MESSAGE } from "../receptionists/resetMessages.js";
  import ListPageHeader from "#lib/components/ListPageHeader.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import ConfirmDialog from "#lib/components/ConfirmDialog.svelte";
  import { formatLocalDate } from "#lib/utils/formatters.js";

  /** @type {import('./$types').PageData} */
  export let data;
  /** @type {import('./$types').ActionData} */
  export let form;

  let searchQuery = "";
  /** @type {{ name: string; opener: HTMLButtonElement } | null} */
  let pendingReset = null;
  /** @type {{ name: string; message: string } | null} */
  let resetFailure = null;
  let resetting = false;
  let leaveWarned = false;
  let destroyed = false;
  beforeNavigate(({ type, cancel }) => {
    if (!resetting) return;
    if (type === "leave") {
      // The browser may cancel the unload. Keep the response valid if it does.
      cancel();
      return;
    }
    if (!leaveWarned) {
      cancel();
      leaveWarned = true;
    }
  });
  // A permitted navigation can still be superseded before leaving the list.
  onDestroy(() => (destroyed = true));
  /**
   * @param {unknown} value
   * @returns {value is { reset: true; resetId: string; temporaryPassword: string; personName: string; personEmail: string }}
   */
  function isResetForm(value) {
    if (!value || typeof value !== "object") return false;
    const candidate = /** @type {Record<string, unknown>} */ (value);
    return (
      candidate.reset === true &&
      typeof candidate.resetId === "string" &&
      typeof candidate.temporaryPassword === "string" &&
      typeof candidate.personName === "string" &&
      typeof candidate.personEmail === "string"
    );
  }
  $: resetForm = isResetForm(form) ? form : null;

  /** @param {Event} event @param {string} name */
  function requestReset(event, name) {
    resetFailure = null;
    pendingReset = {
      name,
      opener: /** @type {HTMLButtonElement} */ (event.currentTarget),
    };
  }
  function confirmReset() {
    if (!resetting) pendingReset?.opener.form?.requestSubmit();
  }
  async function cancelReset() {
    const opener = pendingReset?.opener;
    pendingReset = null;
    await tick();
    opener?.focus();
  }
  /** @type {import('$app/forms').SubmitFunction} */
  function submitReset({ cancel }) {
    const target = pendingReset;
    if (!target || resetting) {
      cancel();
      return;
    }
    leaveWarned = false;
    resetting = true;
    return async ({ result, update }) => {
      if (destroyed) return;
      const outcome = /** @type {any} */ (
        result.type === "success" || result.type === "failure"
          ? result.data
          : null
      );
      pendingReset = null;
      resetting = false;
      await tick();
      if (destroyed) return;
      if (result.type === "redirect") await update();
      else if (isResetForm(outcome)) {
        // Keep the credential on this instance. A router update can navigate
        // back to the action URL while a history traversal is still pending.
        form = outcome;
      } else {
        resetFailure = {
          name: target.name,
          message: outcome?.error ?? UNCONFIRMED_RESET_MESSAGE,
        };
        target.opener.focus();
      }
    };
  }
  async function closeResetPanel() {
    const id = resetForm?.resetId;
    form = null;
    await tick();
    document.getElementById(`reset-password-${id}`)?.focus();
  }
  /** @param {HTMLElement} node */
  function focusOnMount(node) {
    node.focus();
  }

  /** @type {{ form: HTMLFormElement; name: string } | null} */
  let pendingDelete = null;

  /**
   * Opens the in-page confirm dialog instead of the browser's confirm()
   * (design.md §6.1).
   * @param {any} event
   * @param {string} name
   */
  function requestDelete(event, name) {
    pendingDelete = { form: event.currentTarget, name };
  }

  let deleting = false;

  function confirmDelete() {
    if (deleting) return;
    const pending = pendingDelete;
    if (!pending) return;
    deleting = true;
    pending.form.submit();
  }

  $: isDentist = data.user?.role === "DENTIST";

  $: filteredPatients = data.patients.filter(
    function (/** @type {any} */ patient) {
      const search = searchQuery.toLowerCase();
      const fullName = (
        (patient.firstName || "") +
        " " +
        (patient.lastName || "")
      ).toLowerCase();
      const email = (patient.email || "").toLowerCase();
      const dni = (patient.cardIdentity || "").toString();
      return (
        fullName.indexOf(search) !== -1 ||
        email.indexOf(search) !== -1 ||
        dni.indexOf(search) !== -1
      );
    },
  );
</script>

<svelte:head>
  <title
    >{isDentist
      ? "Pacientes | Dental Clinic"
      : "Lista de Pacientes | Dental Clinic"}</title
  >
</svelte:head>

{#if isDentist}
  <section class="dentist-page">
    <div class="dentist-wrap">
      <div class="dentist-page-head">
        <div class="dentist-head-title">
          <h1>Pacientes</h1>
          <p class="dentist-head-meta">
            Directorio de consulta. Para dar de alta o editar datos, contactá a
            administración.
          </p>
        </div>
      </div>

      {#if data.error}
        <div class="dentist-sheet">
          <EmptyState
            variant="error"
            title="No pudimos cargar los pacientes"
            message="Falló la conexión. Intentá nuevamente en unos segundos."
            level={2}
          />
          <div class="dentist-state-actions">
            <a href="/patients" class="btn btn-primary" data-sveltekit-reload>
              Reintentar
            </a>
          </div>
        </div>
      {:else}
        <div class="dentist-toolbar">
          <div class="dentist-search-box">
            <i class="bi bi-search dentist-search-icon" aria-hidden="true"></i>
            <input
              type="search"
              id="patients-search"
              class="dentist-search-input"
              placeholder="Buscar por nombre, DNI o email…"
              aria-label="Buscar paciente"
              bind:value={searchQuery}
            />
            {#if searchQuery}
              <button
                type="button"
                class="dentist-search-clear"
                aria-label="Limpiar búsqueda"
                on:click={() => {
                  searchQuery = "";
                  document.getElementById("patients-search")?.focus();
                }}
              >
                <i class="bi bi-x-lg" aria-hidden="true"></i>
              </button>
            {/if}
          </div>
          <p class="dentist-result-count" aria-live="polite">
            {filteredPatients.length}
            {filteredPatients.length === 1 ? "paciente" : "pacientes"}
          </p>
        </div>

        {#if filteredPatients.length > 0}
          <div class="dentist-table-region">
            <div class="dentist-sheet dentist-sheet-table">
              <!-- svelte-ignore a11y-no-redundant-roles -->
              <table class="dentist-data-table" role="table">
                <caption class="visually-hidden"
                  >Directorio de pacientes</caption
                >
                <!-- svelte-ignore a11y-no-redundant-roles -->
                <thead role="rowgroup">
                  <!-- svelte-ignore a11y-no-redundant-roles -->
                  <tr role="row">
                    <th scope="col" role="columnheader">DNI</th>
                    <th scope="col" role="columnheader">Nombre completo</th>
                    <th scope="col" role="columnheader">Email</th>
                    <th scope="col" role="columnheader">Admisión</th>
                  </tr>
                </thead>
                <!-- svelte-ignore a11y-no-redundant-roles -->
                <tbody role="rowgroup">
                  {#each filteredPatients as patient, index (patient.id ?? `dentist-patient-${index}`)}
                    <!-- svelte-ignore a11y-no-redundant-roles -->
                    <tr role="row">
                      <td
                        data-label="DNI"
                        role="cell"
                        class="dentist-cell-nowrap"
                        >{patient.cardIdentity || "N/A"}</td
                      >
                      <td data-label="Nombre completo" role="cell"
                        >{patient.firstName} {patient.lastName}</td
                      >
                      <td
                        data-label="Email"
                        role="cell"
                        class="dentist-cell-muted">{patient.email}</td
                      >
                      <td
                        data-label="Admisión"
                        role="cell"
                        class="dentist-cell-nowrap"
                        >{formatLocalDate(patient.admissionDate) || "N/A"}</td
                      >
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          </div>
        {:else}
          <div class="dentist-sheet">
            <EmptyState
              title="No se encontraron pacientes"
              message="Modificá tu búsqueda para ver otros pacientes."
              level={2}
            />
          </div>
        {/if}
      {/if}
    </div>
  </section>
{:else}
  <div class="main-content">
    <div class="list-wrap">
      <div class="content-card">
        {#if resetForm}
          <h1 tabindex="-1" use:focusOnMount>Contraseña nueva generada</h1>
          <TemporaryPasswordPanel
            password={resetForm.temporaryPassword}
            notice="Esta contraseña temporal se muestra una sola vez. La persona deberá cambiarla al volver a iniciar sesión."
            dismissLabel="Volver al listado"
            on:dismiss={closeResetPanel}
          >
            Contraseña nueva para <strong>{resetForm.personName}</strong>
            ({resetForm.personEmail}). La anterior ya no funciona y sus sesiones
            quedaron cerradas.
          </TemporaryPasswordPanel>
        {:else}
          <ListPageHeader
            title="Lista de Pacientes"
            bind:searchQuery
            searchLabel="Buscar paciente"
            searchPlaceholder="Nombre, email o DNI..."
            resultCount={filteredPatients.length}
            addHref="/patients/add"
            addLabel="Agregar Paciente"
            canAdd={data.user?.role === "ADMIN"}
          />

          {#if resetFailure}
            <div class="alert alert-danger" role="alert">
              <strong>{resetFailure.name}</strong>: {resetFailure.message}
            </div>
          {/if}
          {#if data.error}
            <div
              class="alert alert-danger d-flex align-items-center justify-content-between flex-wrap gap-2"
              role="alert"
            >
              <span>{data.error}</span>
              <a href="/patients" class="btn btn-sm btn-outline-danger">
                Reintentar
              </a>
            </div>
          {/if}

          {#if form?.error}
            <!-- Surface the delete action's structured 409 (e.g. blocked deletion) -->
            <div class="alert alert-danger" role="alert">{form.error}</div>
          {:else if form?.success}
            <div class="alert alert-success" role="status">
              <i class="bi bi-check-circle me-2" aria-hidden="true"></i>
              Paciente eliminado correctamente.
            </div>
          {/if}

          <!-- Tabla de pacientes -->
          {#if filteredPatients.length > 0}
            <div class="table-container">
              <!-- svelte-ignore a11y-no-redundant-roles -->
              <!-- role is redundant on desktop but load-bearing below 768px, where
               display:block strips the implicit table roles. See tables.css. -->
              <table class="table table-striped table-hover mb-0" role="table">
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">DNI</th>
                    <th scope="col">Nombre Completo</th>
                    <th scope="col">Email</th>
                    <th scope="col">Fecha Admisión</th>
                    <th scope="col" class="text-center">Acciones</th>
                  </tr>
                </thead>
                <!-- svelte-ignore a11y-no-redundant-roles -->
                <tbody role="rowgroup">
                  {#each filteredPatients as patient, index (patient.id ?? `idx-${index}`)}
                    <!-- svelte-ignore a11y-no-redundant-roles -->
                    <tr role="row">
                      <td data-label="#" role="cell">{index + 1}</td>
                      <td data-label="DNI" role="cell"
                        >{patient.cardIdentity || "N/A"}</td
                      >
                      <td data-label="Nombre Completo" role="cell"
                        >{patient.firstName} {patient.lastName}</td
                      >
                      <td data-label="Email" role="cell">{patient.email}</td>
                      <td data-label="Fecha Admisión" role="cell"
                        >{formatLocalDate(patient.admissionDate) || "N/A"}</td
                      >
                      <td data-label="Acciones" role="cell" class="text-center">
                        <div
                          class="d-flex flex-wrap justify-content-center gap-2"
                        >
                          {#if data.user?.role === "ADMIN"}
                            <a
                              href="/patients/edit/{patient.id}"
                              class="btn btn-sm btn-outline-primary"
                              title="Editar"
                              aria-label="Editar paciente {patient.firstName} {patient.lastName}"
                            >
                              <i class="bi bi-pencil" aria-hidden="true"></i>
                            </a>
                            <form
                              method="POST"
                              action="?/resetPassword"
                              use:enhance={submitReset}
                            >
                              <input
                                type="hidden"
                                name="id"
                                value={patient.id}
                              />
                              <button
                                type="button"
                                id="reset-password-{patient.id}"
                                class="btn btn-outline-primary btn-row-text"
                                aria-label="Generar contraseña nueva para {patient.firstName} {patient.lastName}"
                                on:click={(event) =>
                                  requestReset(
                                    event,
                                    `${patient.firstName} ${patient.lastName}`,
                                  )}>Generar contraseña nueva</button
                              >
                            </form>
                            <form
                              method="POST"
                              action="?/delete"
                              on:submit|preventDefault={(e) =>
                                requestDelete(
                                  e,
                                  `al paciente ${patient.firstName} ${patient.lastName}`,
                                )}
                            >
                              <input
                                type="hidden"
                                name="id"
                                value={patient.id}
                              />
                              <button
                                type="submit"
                                class="btn btn-sm btn-danger-outline"
                                title="Eliminar"
                                aria-label="Eliminar paciente {patient.firstName} {patient.lastName}"
                              >
                                <i class="bi bi-trash" aria-hidden="true"></i>
                              </button>
                            </form>
                          {:else}
                            <span class="text-token-muted">—</span>
                          {/if}
                        </div>
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {:else}
            <EmptyState
              title="No se encontraron pacientes"
              message={data.user?.role === "ADMIN"
                ? "Agregá un paciente o modificá tu búsqueda."
                : "Modificá tu búsqueda para ver otros pacientes."}
            />
          {/if}
        {/if}
      </div>
    </div>
  </div>

  {#if pendingReset}
    <ConfirmDialog
      open={true}
      busy={resetting}
      warning={resetting && leaveWarned
        ? "Esperá a que aparezca la contraseña nueva. Si salís ahora, podés perderla y tener que generar otra. Para salir igual, volvé a intentarlo."
        : ""}
      variant="primary"
      title="Generar contraseña nueva"
      message={pendingReset
        ? `La contraseña actual de ${pendingReset.name} deja de funcionar y se cierran sus sesiones abiertas. Vas a ver la clave temporal una sola vez.`
        : ""}
      confirmLabel={resetting ? "Generando..." : "Generar"}
      on:confirm={confirmReset}
      on:cancel={cancelReset}
    />
  {:else}
    <ConfirmDialog
      open={!!pendingDelete}
      busy={deleting}
      title="Eliminar paciente"
      message={pendingDelete
        ? `¿Querés eliminar ${pendingDelete.name}? Esta acción no se puede deshacer.`
        : ""}
      on:confirm={confirmDelete}
      on:cancel={() => (pendingDelete = null)}
    />
  {/if}
{/if}
