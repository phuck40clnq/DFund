import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { resolve } from "node:path";

// Wipes local chain state, backend data and the recorded contract addresses so the next
// `pnpm demo` redeploys the contracts from the current source.
const root = resolve(import.meta.dirname, "..");
// A running Anvil would rewrite its state file a second later, undoing the reset.
execFileSync(process.execPath, [resolve(import.meta.dirname, "demo-stop.mjs")], {
  stdio: "inherit",
});
// The .bak checkpoint must go too: `pnpm demo` would otherwise "recover" the old chain from it.
for (const path of [
  ".demo/anvil-state.json",
  ".demo/anvil-state.json.bak",
  ".demo/anvil-state.json.next",
  ".demo/pgdata",
  "deployments/local.json",
]) {
  rmSync(resolve(root, path), { recursive: true, force: true });
  console.log(`Removed ${path}`);
}
console.log("Local demo data reset. Run pnpm demo to start fresh.");
