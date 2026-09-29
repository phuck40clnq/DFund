import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";

// Starts a clean demo stack, drives it with a real browser (apps/web/e2e/ui.test.mjs), stops it.
const root = resolve(import.meta.dirname, "..");
const windows = process.platform === "win32";
const node = process.execPath;

spawnSync(node, [resolve(root, "scripts/demo-reset.mjs")], { stdio: "inherit" });
const stack = spawn(node, [resolve(root, "scripts/demo.mjs")], {
  cwd: root,
  stdio: ["ignore", "pipe", "inherit"],
});
let ready = false;
stack.stdout.on("data", (chunk) => {
  const text = chunk.toString();
  if (process.env.UI_TEST_VERBOSE) process.stdout.write(text);
  if (text.includes("DFund demo is ready")) ready = true;
});
const exited = new Promise((done) => stack.once("exit", () => done("exit")));

let code = 1;
try {
  const started = Date.now();
  while (!ready) {
    if (stack.exitCode !== null) throw new Error("Demo stack stopped during startup");
    if (Date.now() - started > 240_000) throw new Error("Demo stack did not become ready");
    await new Promise((wait) => setTimeout(wait, 500));
  }
  // Asynchronous on purpose: the stack's stdout is a pipe, and a blocked event loop stops us
  // reading it, which fills the pipe and freezes Anvil mid-request.
  const test = spawn(
    windows ? "pnpm.cmd" : "pnpm",
    ["--filter", "@dfund/web", "exec", "node", "e2e/ui.test.mjs"],
    { cwd: root, stdio: "inherit", shell: windows },
  );
  code = await new Promise((done) => test.once("exit", (status) => done(status ?? 1)));
} catch (error) {
  console.error(error.message);
} finally {
  stack.kill();
  await Promise.race([exited, new Promise((wait) => setTimeout(wait, 4000))]);
  spawnSync(node, [resolve(root, "scripts/demo-stop.mjs")], { stdio: "inherit" });
}
process.exit(code);
