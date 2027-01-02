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
   * `showMark={false}` leaves out the asterisk where a screen already says that
   * everything is required.
   *
   * @type {{
   *   name: string,
   *   label: string,
   *   id?: string,
   *   value?: string | number,
   *   error?: string,
   *   required?: boolean,
   *   showMark?: boolean,
   *   lockedNote?: string,
   *   type?: "text" | "email" | "tel" | "date",
   *   inputmode?: "text" | "numeric" | "email",
   *   autocomplete?: import("svelte/elements").FullAutoFill,
   *   spellcheck?: boolean,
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
    showMark = required,
    lockedNote,
    type = "text",
    inputmode,
    autocomplete,
    spellcheck,
    maxlength,
    placeholder,
  } = $props();

  const isEmail = $derived(type === "email" || inputmode === "email");
</script>

<FieldFrame {name} {id} {label} {error} required={showMark} note={lockedNote}>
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
      autocapitalize={isEmail ? "none" : undefined}
      spellcheck={isEmail ? false : spellcheck}
      defaultValue={value ?? ""}
      disabled={Boolean(lockedNote)}
      aria-invalid={field.invalid ? "true" : undefined}
      aria-describedby={field.describedBy}
      {required}
    />
  {/snippet}
</FieldFrame>
