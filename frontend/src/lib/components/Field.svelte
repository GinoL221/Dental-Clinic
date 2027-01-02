<script>
  import FieldFrame from "#lib/components/FieldFrame.svelte";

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
</script>

<FieldFrame {name} {id} {label} {error} {required} note={lockedNote}>
  {#snippet children(field)}
    {#if lockedNote}
      <input type="hidden" {name} {value} />
    {/if}
    <input
      {id}
      name={lockedNote ? undefined : name}
      class="form-control auth-input"
      class:is-invalid={field.invalid}
      {type}
      {inputmode}
      {autocomplete}
      {maxlength}
      {placeholder}
      autocapitalize={type === "email" ? "none" : undefined}
      spellcheck={type === "email" ? "false" : undefined}
      defaultValue={value ?? ""}
      disabled={Boolean(lockedNote)}
      aria-invalid={field.invalid ? "true" : undefined}
      aria-describedby={field.describedBy}
      {required}
    />
  {/snippet}
</FieldFrame>
