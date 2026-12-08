#!/usr/bin/env node
/**
 * Cross-platform launcher for `next` that enables Node's built-in SQLite
 * (node:sqlite) in every Next.js process, including build workers.
 * On Node >= 22.13 node:sqlite is available without the flag; passing it is harmless.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const nextBin = require.resolve("next/dist/bin/next");
const flags = "--experimental-sqlite --no-warnings=ExperimentalWarning";
const env = { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} ${flags}`.trim() };

const child = spawn(process.execPath, [nextBin, ...process.argv.slice(2)], { stdio: "inherit", env });
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(sig, () => child.kill(sig));
}
child.on("exit", (code, signal) => (signal ? process.kill(process.pid, signal) : process.exit(code ?? 0)));
