<script>
  import FieldError from "#lib/components/FieldError.svelte";

  /**
   * A text field with its label, its required mark and its error.
   *
   * It sets `defaultValue` instead of `value`: with `value`, Svelte would
   * overwrite what was typed before the page finished loading.
   *
   * With `lockedNote` the field is shown but cannot be edited; a hidden input
   * sends its value, because a disabled one sends nothing.
   *
   * @type {{
   *   name: string,
   *   label: string,
   *   id?: string,
   *   value?: string | number,
   *   error?: string,
   *   required?: boolean,
   *   lockedNote?: string,
   *   type?: "text" | "email" | "tel" | "date",
   *   inputmode?: "numeric",
   *   autocomplete?: import("svelte/elements").FullAutoFill,
   *   maxlength?: number,
   *   placeholder?: string,
   * }}
   */
  let {
    name,
    label,
    id = name,
    value,
    error,
    required = false,
    lockedNote,
    type = "text",
    inputmode,
    autocomplete,
    maxlength,
    placeholder,
  } = $props();

  const describedBy = $derived(
    [error && `${name}-error`, lockedNote && `${name}-role-note`]
      .filter(Boolean)
      .join(" ") || undefined,
  );
</script>

<label for={id} class="form-label"
  >{label}
  {#if required}<span aria-hidden="true">*</span>{/if}</label
>
{#if lockedNote}
  <input type="hidden" {name} {value} />
{/if}
<input
  {id}
  name={lockedNote ? undefined : name}
  class="form-control auth-input"
  class:is-invalid={Boolean(error)}
  {type}
  {inputmode}
  {autocomplete}
  {maxlength}
  {placeholder}
  autocapitalize={type === "email" ? "none" : undefined}
  spellcheck={type === "email" ? "false" : undefined}
  defaultValue={value ?? ""}
  disabled={Boolean(lockedNote)}
  aria-invalid={error ? "true" : undefined}
  aria-describedby={describedBy}
  {required}
/>
{#if lockedNote}
  <div id="{name}-role-note" class="auth-help-text">{lockedNote}</div>
{/if}
<FieldError {name} {error} />
