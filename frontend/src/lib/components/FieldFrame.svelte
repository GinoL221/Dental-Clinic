<script>
  import FieldError from "#lib/components/FieldError.svelte";

  /**
   * The label, the note and the error around one control of any kind. Use Field
   * for a plain text field.
   *
   * `children` receives what the control has to carry: `invalid`, for
   * `is-invalid` and `aria-invalid`, and `describedBy`, for `aria-describedby`.
   * `helpId` names a help text that is already somewhere else on the screen.
   *
   * @type {{
   *   name: string,
   *   label: string,
   *   id?: string,
   *   error?: string,
   *   required?: boolean,
   *   note?: string,
   *   helpId?: string,
   *   children: import("svelte").Snippet<
   *     [{ invalid: boolean, describedBy: string | undefined }]
   *   >,
   * }}
   */
  let {
    name,
    label,
    id = name,
    error,
    required = false,
    note,
    helpId,
    children,
  } = $props();

  const field = $derived({
    invalid: Boolean(error),
    describedBy:
      [error && `${name}-error`, note && `${name}-role-note`, helpId]
        .filter(Boolean)
        .join(" ") || undefined,
  });
</script>

<label for={id} class="form-label"
  >{label}
  {#if required}<span aria-hidden="true">*</span>{/if}</label
>
{@render children(field)}
{#if note}
  <div id="{name}-role-note" class="auth-help-text">{note}</div>
{/if}
<FieldError {name} {error} />
