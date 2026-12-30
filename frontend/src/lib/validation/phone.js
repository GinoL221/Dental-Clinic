// Mirrors the API rule (backend `@Phone`): digits, spaces, + - ( ), 8 to 15 digits,
// at most 30 characters once trimmed. The API stays the authority.
const ALLOWED_PATTERN = /^[0-9 +()-]+$/;
const MAX_LENGTH = 30;

export const PHONE_ERROR = "Ingresá un teléfono válido, con código de área";

/**
 * @param {string} value
 * @returns {boolean}
 */
export function isValidPhone(value) {
  const phone = value.trim();
  if (phone.length > MAX_LENGTH || !ALLOWED_PATTERN.test(phone)) return false;
  const digits = phone.replace(/\D/g, "").length;
  return digits >= 8 && digits <= 15;
}
