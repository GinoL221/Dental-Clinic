import { spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { test as base, expect } from "@playwright/test";

// Both children bind port 0 and report the port they really got over IPC, so
// readiness can only come from a process this test owns. They exit if the
// Playwright worker disappears.
const EXIT_WITH_PARENT = 'process.on("disconnect", () => process.exit());';

// Preloaded into the mock backend, which only knows its configured port.
const REPORT_LISTENING_PORT = `
  import { Server } from "node:net";
  const listen = Server.prototype.listen;
  Server.prototype.listen = function (...args) {
    this.once("listening", () => process.send(this.address().port));
    return listen.apply(this, args);
  };
  ${EXIT_WITH_PARENT}
`;

// The build is served through Vite's API. It runs in its own process because
// the app reads BACKEND_URL once, when its server modules are first loaded.
const PREVIEW_SERVER = `
  import { preview } from "vite";
  ${EXIT_WITH_PARENT}
  const server = await preview({
    preview: { host: "127.0.0.1", port: 0, strictPort: true },
  });
  process.send(server.httpServer.address().port);
`;

/**
 * Starts a Node child and waits for it to report its own listening port. A
 * spawn failure or an early exit rejects; the test timeout bounds the rest.
 *
 * @param {import('node:child_process').ChildProcess[]} children
 * @param {string[]} args
 * @param {string} cwd
 * @param {Record<string, string>} env
 * @returns {Promise<string>} the child's base URL
 */
function startServer(children, args, cwd, env) {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  children.push(child);
  return new Promise((resolve, reject) => {
    child.once("message", (port) => resolve(`http://127.0.0.1:${port}`));
    child.once("error", reject);
    child.once("exit", (code, signal) =>
      reject(
        new Error(
          `Server exited before listening (${signal ?? code}): ${args}`,
        ),
      ),
    );
  });
}

/** @param {import('node:child_process').ChildProcess} child */
async function stopServer(child) {
  // A child that never spawned has no pid and will never emit "exit".
  if (!child.pid || child.exitCode !== null || child.signalCode !== null)
    return;
  const exited = once(child, "exit");
  child.kill();
  await exited;
}

// Other specs reset the shared mock backend while they run in parallel, which
// would erase the booking under test. Each test here gets its own backend and
// its own preview of the build that `webServer` already produced.
export const test = base.extend(
  /** @type {import('@playwright/test').Fixtures<{ stack: { frontendUrl: string, backendUrl: string } }, {}, import('@playwright/test').PlaywrightTestArgs & import('@playwright/test').PlaywrightTestOptions>} */ ({
    // eslint-disable-next-line no-empty-pattern
    stack: async ({}, use, testInfo) => {
      const root = path.join(testInfo.project.testDir, "..");
      /** @type {import('node:child_process').ChildProcess[]} */
      const children = [];
      try {
        const backendUrl = await startServer(
          children,
          [
            "--import",
            `data:text/javascript,${encodeURIComponent(REPORT_LISTENING_PORT)}`,
            "tests/mock-backend.js",
          ],
          root,
          { E2E_BACKEND_PORT: "0" },
        );
        const frontendUrl = await startServer(
          children,
          ["--input-type=module", "--eval", PREVIEW_SERVER],
          root,
          { BACKEND_URL: backendUrl },
        );
        await use({ frontendUrl, backendUrl });
      } finally {
        await Promise.all(children.map(stopServer));
      }
    },
    baseURL: async ({ stack }, use) => use(stack.frontendUrl),
  }),
);

export { expect };
