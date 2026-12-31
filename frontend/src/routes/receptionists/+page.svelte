<script>
  import { onDestroy, tick } from "svelte";
  import { enhance } from "$app/forms";
  import ConfirmDialog from "#lib/components/ConfirmDialog.svelte";
  import ListPageHeader from "#lib/components/ListPageHeader.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import TemporaryPasswordPanel from "#lib/components/TemporaryPasswordPanel.svelte";
  import { UNCONFIRMED_RESET_MESSAGE } from "./resetMessages.js";

  /** @type {import('./$types').PageData} */
  export let data;
  /** @type {import('./$types').ActionData} */
  export let form = null;

  let searchQuery = "";

  /** @type {{ name: string; opener: HTMLButtonElement } | null} */
  let pending = null;
  let isResetting = false;
  let hasLeft = false;
  onDestroy(() => (hasLeft = true));
  /** @type {{ name: string; message: string } | null} */
  let failure = null;

  $: resetForm = form && "reset" in form && form.reset ? form : null;

  /**
   * @param {Event} event
   * @param {string} name
   */
  function requestReset(event, name) {
    failure = null;
    pending = {
      name,
      opener: /** @type {HTMLButtonElement} */ (event.currentTarget),
    };
  }

  function confirmReset() {
    if (!isResetting) pending?.opener.form?.requestSubmit();
  }

  async function cancelReset() {
    const opener = pending?.opener;
    pending = null;
    await tick();
    opener?.focus();
  }

  /** @type {import('$app/forms').SubmitFunction} */
  function submitReset({ cancel }) {
    const target = pending;
    if (!target || isResetting) {
      cancel();
      return;
    }
    isResetting = true;
    return async ({ result, update }) => {
      // Applying it now would show this password over another page or person.
      if (hasLeft) return;
      const outcome = /** @type {any} */ (
        result.type === "success" || result.type === "failure"
          ? result.data
          : null
      );
      // The dialog closes first: nothing outside a modal can take focus.
      pending = null;
      isResetting = false;
      await tick();

      if (result.type === "redirect") {
        await update();
      } else if (outcome?.reset) {
        // No reload: a failing one would replace the page and lose the password.
        await update({ reset: false, invalidateAll: false });
      } else {
        failure = {
          name: target.name,
          message: outcome?.error ?? UNCONFIRMED_RESET_MESSAGE,
        };
        target.opener.focus();
      }
    };
  }

  async function closePanel() {
    const id = resetForm?.resetId;
    form = null;
    await tick();
    document.getElementById(`reset-password-${id}`)?.focus();
  }

  /** @param {HTMLElement} node */
  function focusOnMount(node) {
    node.focus();
  }

  $: filteredReceptionists = data.receptionists.filter(
    function (/** @type {any} */ person) {
      const search = searchQuery.toLowerCase();
      const fullName =
        `${person.firstName || ""} ${person.lastName || ""}`.toLowerCase();
      const email = (person.email || "").toLowerCase();
      return fullName.includes(search) || email.includes(search);
    },
  );
  $: hasNoAccounts = !data.error && data.receptionists.length === 0;
</script>

<svelte:head>
  <title>Recepción | Dental Clinic</title>
</svelte:head>

<div class="main-content">
  <div class="list-wrap">
    <div class="content-card">
      {#if resetForm}
        <h1 class="reset-heading" tabindex="-1" use:focusOnMount>
          Contraseña nueva generada
        </h1>
        <TemporaryPasswordPanel
          password={resetForm.temporaryPassword}
          notice="Esta contraseña temporal se muestra una sola vez. La persona deberá cambiarla al volver a iniciar sesión."
          dismissLabel="Volver al listado"
          on:dismiss={closePanel}
        >
          Contraseña nueva para <strong>{resetForm.personName}</strong>
          ({resetForm.personEmail}). La anterior ya no funciona y sus sesiones
          quedaron cerradas.
        </TemporaryPasswordPanel>
      {:else}
        <ListPageHeader
          title="Cuentas de Recepción"
          bind:searchQuery
          searchLabel="Buscar recepcionista"
          searchPlaceholder="Nombre o email..."
          resultCount={data.error ? undefined : filteredReceptionists.length}
          addHref="/receptionists/add"
          addLabel="Agregar recepcionista"
          canAdd={!hasNoAccounts}
        />

        {#if failure}
          <div class="alert alert-danger" role="alert">
            <strong>{failure.name}</strong>: {failure.message}
          </div>
        {/if}

        {#if data.error}
          <div
            class="alert alert-danger d-flex align-items-center justify-content-between flex-wrap gap-2"
            role="alert"
          >
            <span>{data.error}</span>
            <a href="/receptionists" class="btn btn-sm btn-outline-danger">
              Reintentar
            </a>
          </div>
        {:else if hasNoAccounts}
          <div class="text-center">
            <EmptyState
              title="Todavía no hay cuentas de recepción"
              message="Creá una cuenta para cada persona que atiende en recepción."
            />
            <a href="/receptionists/add" class="btn btn-add-primary">
              <i class="bi bi-plus-circle me-2" aria-hidden="true"></i>Agregar
              recepcionista
            </a>
          </div>
        {:else if filteredReceptionists.length > 0}
          <div class="table-container">
            <!-- svelte-ignore a11y-no-redundant-roles -->
            <!-- role is redundant on desktop but load-bearing below 768px, where
               display:block strips the implicit table roles. See tables.css. -->
            <table class="table table-striped table-hover mb-0" role="table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Nombre Completo</th>
                  <th scope="col">Email</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <!-- svelte-ignore a11y-no-redundant-roles -->
              <tbody role="rowgroup">
                {#each filteredReceptionists as person, index (person.id)}
                  <!-- svelte-ignore a11y-no-redundant-roles -->
                  <tr role="row">
                    <td data-label="#" role="cell">{index + 1}</td>
                    <td data-label="Nombre Completo" role="cell"
                      >{person.firstName} {person.lastName}</td
                    >
                    <td data-label="Email" role="cell">{person.email}</td>
                    <td data-label="Acciones" role="cell">
                      <form
                        method="POST"
                        action="?/resetPassword"
                        use:enhance={submitReset}
                      >
                        <input type="hidden" name="id" value={person.id} />
                        <button
                          type="button"
                          id="reset-password-{person.id}"
                          class="btn btn-outline-primary btn-row-text"
                          aria-label="Generar contraseña nueva para {person.firstName} {person.lastName}"
                          on:click={(event) =>
                            requestReset(
                              event,
                              `${person.firstName} ${person.lastName}`,
                            )}
                        >
                          Generar contraseña nueva
                        </button>
                      </form>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {:else}
          <EmptyState
            title="No se encontraron recepcionistas"
            message="Modificá tu búsqueda para ver otras cuentas."
          />
        {/if}
      {/if}
    </div>
  </div>
</div>

<ConfirmDialog
  open={Boolean(pending)}
  busy={isResetting}
  variant="primary"
  title="Generar contraseña nueva"
  message={pending
    ? `La contraseña actual de ${pending.name} deja de funcionar y se cierran sus sesiones abiertas. Vas a ver la clave temporal una sola vez.`
    : ""}
  confirmLabel={isResetting ? "Generando..." : "Generar"}
  on:confirm={confirmReset}
  on:cancel={cancelReset}
/>

<style>
  .reset-heading {
    margin-bottom: var(--s-5);
    color: var(--ink);
    font-size: var(--fs-6);
    font-weight: 800;
    overflow-wrap: anywhere;
  }
</style>
