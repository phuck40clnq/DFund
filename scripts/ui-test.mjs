import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { mkdirSync, readFileSync } from "node:fs";
import { parseShareOrigin } from "./share-config.mjs";
// Uses a running local app or shared HTTPS origin. Adds test data; never resets it.
const root = resolve(import.meta.dirname, "..");
try {
  const share = process.argv.includes("--share");
  const base =
    process.env.UI_BASE ??
    (share
      ? parseShareOrigin(JSON.parse(readFileSync(resolve(root, ".demo/share.json"), "utf8")).origin)
      : "http://127.0.0.1:5173");
  // The shared suite also calls the API, reads the local deployment file and sends transactions to
  // Anvil at RPC_URL (default http://127.0.0.1:8545), so it only runs on the machine that runs the
  // demo, with --share too. A shared demo serves the API from the page's own origin; the local demo
  // serves it on port 3001. A failing shared run saves a screenshot in .demo/screens-v2/, which CI
  // uploads with the v2 screenshots.
  const screens = resolve(root, ".demo/screens-v2");
  mkdirSync(screens, { recursive: true });
  const env = {
    ...process.env,
    UI_BASE: base,
    API_BASE: process.env.API_BASE ?? (share ? base : "http://127.0.0.1:3001"),
    LOCAL_DEPLOYMENT_FILE:
      process.env.LOCAL_DEPLOYMENT_FILE ?? resolve(root, "deployments/local.json"),
    FAIL_SCREENSHOT:
      process.env.FAIL_SCREENSHOT ?? resolve(screens, `shared-failure-${Date.now()}.png`),
  };
  for (const suite of ["auth", "shared", "v2", "metamask", "google"]) {
    console.log(`\nRunning ${suite} browser checks`);
    const child = spawn(process.execPath, [resolve(root, `apps/web/e2e/${suite}.test.mjs`)], {
      cwd: root,
      stdio: "inherit",
      env,
    });
    const code = await new Promise((resolveExit, reject) => {
      child.once("error", reject);
      child.once("exit", resolveExit);
    });
    if (code !== 0) throw new Error(`${suite} browser checks failed (exit ${code}).`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
