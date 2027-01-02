<script>
  import FieldError from "#lib/components/FieldError.svelte";

  /**
   * A text field with its label, its required mark and its error.
   *
   * Every attribute is written out instead of spread, and `value` has no
   * fallback: otherwise Svelte would overwrite what was typed before the page
   * finished loading.
   *
   * @type {{
   *   name: string,
   *   label: string,
   *   value?: string,
   *   error?: string,
   *   required?: boolean,
   *   type?: "text" | "email" | "tel",
   *   inputmode?: "numeric",
   *   autocomplete?: import("svelte/elements").FullAutoFill,
   *   maxlength?: number,
   * }}
   */
  let {
    name,
    label,
    value,
    error,
    required = false,
    type = "text",
    inputmode,
    autocomplete = "off",
    maxlength,
  } = $props();
</script>

<label for={name} class="form-label"
  >{label}
  {#if required}<span aria-hidden="true">*</span>{/if}</label
>
<input
  id={name}
  {name}
  class="form-control auth-input"
  class:is-invalid={Boolean(error)}
  {type}
  {inputmode}
  {autocomplete}
  {maxlength}
  autocapitalize={type === "email" ? "none" : undefined}
  spellcheck={type === "email" ? "false" : undefined}
  {value}
  aria-invalid={error ? "true" : undefined}
  aria-describedby={error ? `${name}-error` : undefined}
  {required}
/>
<FieldError {name} {error} />
