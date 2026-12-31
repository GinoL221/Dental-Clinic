/** Registration outcome unknown: shared by the server action and a lost response. */
export const UNCONFIRMED_REGISTRATION_MESSAGE =
  "No pudimos confirmar si el paciente quedó registrado. Antes de reintentar, buscá el DNI; si ya figura, derivá a administración: la clave temporal no se vuelve a mostrar.";

/**
 * Too many attempts (429): how long to wait comes from `Retry-After`.
 *
 * @param {any} err
 * @returns {string}
 */
export function tooManyAttemptsMessage(err) {
  const seconds = Number(err?.response?.headers?.get("retry-after"));
  const minutes = Math.ceil(seconds / 60);
  const wait =
    minutes > 0
      ? `Esperá ${minutes} ${minutes === 1 ? "minuto" : "minutos"}`
      : "Esperá un rato";
  return `Hiciste demasiados intentos. ${wait} antes de volver a intentar.`;
}
