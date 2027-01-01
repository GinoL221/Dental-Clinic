/**
 * Records that a screen could not load its data: only the failure's shape, never
 * the message, token or personal data.
 *
 * @param {string} screen
 * @param {unknown} [failure] nothing when the answer had an unexpected body
 */
export function logLoadFailure(screen, failure) {
  const { status, kind, name } = /** @type {any} */ (
    failure ?? { kind: "unexpected-body" }
  );
  // eslint-disable-next-line no-console -- utils/logger-server.js is CommonJS and cannot be imported here.
  console.error(`${screen} load failed`, { status, kind, name });
}
