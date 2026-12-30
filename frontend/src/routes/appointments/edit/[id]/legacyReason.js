/**
 * Browsers serialize form line breaks as CRLF. Use the exact stored option
 * for both redisplay and PUT, without undoing an intentional replacement.
 * @param {string} submitted
 * @param {string | null | undefined} stored
 */
export function restoreLegacyReason(submitted, stored) {
  if (!stored || !/[\r\n]/.test(submitted)) return submitted;
  return submitted.replace(/\r\n?/g, "\n") === stored.replace(/\r\n?/g, "\n")
    ? stored
    : submitted;
}
