import { execFileSync } from "node:child_process";
import { realpathSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Wipes local chain state, backend data and the recorded contract addresses so the next
// `pnpm demo` redeploys the contracts from the current source.

/** What a reset removes, relative to the repository root. */
export const resetPaths = [
  ".demo/anvil-state.json",
  // The .bak checkpoint must go too: `pnpm demo` would otherwise "recover" the old chain from it.
  ".demo/anvil-state.json.bak",
  ".demo/anvil-state.json.next",
  ".demo/pgdata",
  // Progress files that name funds and steps of the old chain; kept, they make the next setup
  // run skip work (apps/web/e2e/demo-setup.mjs, apps/backend/src/demoFunds.ts).
  ".demo/demo-setup.json",
  ".demo/seed/funds-status.json",
  "deployments/local.json",
];

// Only when run as `pnpm demo:reset`, so tests can read the list without stopping a demo.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(import.meta.dirname, "..");
  // A running Anvil would rewrite its state file a second later, undoing the reset.
  execFileSync(process.execPath, [resolve(import.meta.dirname, "demo-stop.mjs")], {
    stdio: "inherit",
  });
  for (const path of resetPaths) {
    rmSync(resolve(root, path), { recursive: true, force: true });
    console.log(`Removed ${path}`);
  }
  console.log("Local demo data reset. Run pnpm demo to start fresh.");
}
