// The API reads a DNI as a positive 32-bit integer.
const MAX_DNI = 2_147_483_647;

/**
 * Accepts a DNI as people say or write it, with or without dots and spaces.
 *
 * @param {string} value
 * @returns {number | null}
 */
export function parseDni(value) {
  const digits = value.replace(/[.\s]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  const dni = Number(digits);
  return dni > 0 && dni <= MAX_DNI ? dni : null;
}
