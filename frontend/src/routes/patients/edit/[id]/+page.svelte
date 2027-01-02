<script>
  import { enhance } from "$app/forms";
  import { page } from "$app/state";
  import Field from "#lib/components/Field.svelte";
  import FormCard from "#lib/components/FormCard.svelte";
  import { createSubmitEnhance } from "#lib/utils/formEnhance.js";
  import { fieldErrorFor } from "#lib/utils/formatters.js";

  /** @type {import('./$types').PageData} */
  export let data;
  /** @type {import('./$types').ActionData} */
  export let form;

  let isSubmitting = false;
  const handleEnhance = createSubmitEnhance((v) => (isSubmitting = v));

  $: patient = (form && form.oldData) || data.patient;
  $: fieldErrors = form?.fieldErrors;
  // Required only once stored: patients registered earlier may still have none.
  $: phoneRequired = Boolean(data.patient.phone);
  $: isPatientRole = data.user?.role === "PATIENT";
  $: cancelHref = isPatientRole ? "/" : "/patients";
</script>

<svelte:head>
  <title
    >{isPatientRole ? "Mi perfil" : "Editar Paciente"} | Dental Clinic</title
  >
</svelte:head>

<FormCard
  title={isPatientRole ? "Mi perfil" : "Editar Paciente"}
  subtitle={isPatientRole
    ? "Actualizá tus datos personales"
    : "Modificá los datos del paciente"}
  error={form?.error}
  fieldErrors={form?.fieldErrors}
  backHref={cancelHref}
  backLabel={isPatientRole
    ? "Volver al inicio"
    : "Volver a la lista de pacientes"}
>
  <form method="POST" class="auth-form" use:enhance={handleEnhance}>
    {#if isPatientRole && page.url.searchParams.get("saved") === "true" && !form?.error && !form?.fieldErrors}
      <div class="alert alert-success" role="status">
        <i class="bi bi-check-circle me-2" aria-hidden="true"></i>
        Tus datos se actualizaron correctamente.
      </div>
    {/if}

    <p class="auth-required-legend">
      Los campos marcados con <span aria-hidden="true">*</span> son obligatorios.
    </p>

    <div class="mb-3">
      <Field
        name="cardIdentity"
        label="DNI"
        inputmode="numeric"
        placeholder="Ingresá el DNI"
        value={patient.cardIdentity || ""}
        lockedNote={isPatientRole
          ? "Solo lectura para el paciente; lo gestiona administración."
          : undefined}
        error={fieldErrorFor(fieldErrors, "cardIdentity")}
        required
      />
    </div>

    <div class="row">
      <div class="col-md-6 mb-3">
        <Field
          name="firstName"
          label="Nombre"
          autocomplete="given-name"
          placeholder="Ingresá el nombre"
          value={patient.firstName || ""}
          error={fieldErrorFor(fieldErrors, "firstName")}
          required
        />
      </div>
      <div class="col-md-6 mb-3">
        <Field
          name="lastName"
          label="Apellido"
          autocomplete="family-name"
          placeholder="Ingresá el apellido"
          value={patient.lastName || ""}
          error={fieldErrorFor(fieldErrors, "lastName")}
          required
        />
      </div>
    </div>

    <div class="mb-3">
      <Field
        name="email"
        label="Email"
        type="email"
        autocomplete="email"
        placeholder="Ingresá el email"
        value={patient.email || ""}
        lockedNote={isPatientRole
          ? "Solo lectura para el paciente; lo gestiona administración."
          : undefined}
        error={fieldErrorFor(fieldErrors, "email")}
        required
      />
    </div>

    <div class="mb-3">
      <Field
        name="phone"
        label="Teléfono"
        type="tel"
        autocomplete="tel"
        placeholder="11 1234-5678"
        value={patient.phone || ""}
        error={fieldErrorFor(fieldErrors, "phone")}
        required={phoneRequired}
      />
    </div>

    <div class="mb-3">
      <Field
        name="admissionDate"
        label="Fecha de Admisión"
        type="date"
        value={patient.admissionDate || ""}
        lockedNote={isPatientRole
          ? "Solo lectura para el paciente; lo gestiona administración."
          : undefined}
        error={fieldErrorFor(fieldErrors, "admissionDate")}
        required
      />
    </div>

    <div class="mb-3">
      <h2 class="auth-section-heading mt-2 mb-3">Dirección</h2>
      <!-- Dual shape: data.patient nests fields under `address` (API DTO),
           while form?.oldData flattens them at top level after a failed submit. -->

      <div class="row">
        <div class="col-md-8 mb-2">
          <Field
            name="street"
            id="street_edit"
            label="Calle"
            autocomplete="street-address"
            placeholder="Nombre de la calle"
            value={patient.address?.street ?? patient.street ?? ""}
            error={fieldErrorFor(fieldErrors, "address.street")}
          />
        </div>
        <div class="col-md-4 mb-2">
          <Field
            name="number"
            id="number_edit"
            label="Número"
            inputmode="numeric"
            placeholder="Nº"
            value={patient.address?.number ?? patient.number ?? ""}
            error={fieldErrorFor(fieldErrors, "address.number")}
          />
        </div>
      </div>

      <div class="row">
        <div class="col-md-6 mb-2">
          <Field
            name="location"
            id="location_edit"
            label="Localidad"
            autocomplete="address-level2"
            placeholder="Ciudad/Localidad"
            value={patient.address?.location ?? patient.location ?? ""}
            error={fieldErrorFor(fieldErrors, "address.location")}
          />
        </div>
        <div class="col-md-6 mb-2">
          <Field
            name="province"
            id="province_edit"
            label="Provincia"
            autocomplete="address-level1"
            placeholder="Provincia"
            value={patient.address?.province ?? patient.province ?? ""}
            error={fieldErrorFor(fieldErrors, "address.province")}
          />
        </div>
      </div>
    </div>

    <div class="auth-actions">
      <a href={cancelHref} class="btn btn-outline-primary">Cancelar</a>
      <button
        type="submit"
        class="btn auth-btn-primary"
        disabled={isSubmitting}
      >
        {isSubmitting
          ? "Guardando..."
          : isPatientRole
            ? "Guardar cambios"
            : "Actualizar Paciente"}
      </button>
    </div>
  </form>
</FormCard>
