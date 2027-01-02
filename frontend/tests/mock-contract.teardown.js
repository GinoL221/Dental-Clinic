const BACKEND_PORT = Number(process.env.E2E_BACKEND_PORT || 8080);

export default async function checkMockContract() {
  const answer = await fetch(
    `http://127.0.0.1:${BACKEND_PORT}/api/__test/contract-problems`,
  );
  /** @type {string[]} */
  const problems = await answer.json();
  if (problems.length > 0) {
    throw new Error(
      `tests/mock-backend.js differs from docs/openapi.json:\n${problems.join("\n")}`,
    );
  }
}
