<script>
  import FieldError from "#lib/components/FieldError.svelte";

  /**
   * A group of options with its title and its error. An error frames the whole
   * group. `children` receives the id of the message, for each option to name it
   * in `aria-describedby`; a radio does not admit `aria-invalid`.
   *
   * @type {{
   *   name: string,
   *   legend: import("svelte").Snippet,
   *   error?: string,
   *   inline?: boolean,
   *   children: import("svelte").Snippet<[string | undefined]>,
   * }}
   */
  let { name, legend, error, inline = false, children } = $props();
</script>

<fieldset class="admin-choice-group" class:inline class:wrong={Boolean(error)}>
  <legend>{@render legend()}</legend>
  <FieldError {name} {error} />
  {@render children(error ? `${name}-error` : undefined)}
</fieldset>
