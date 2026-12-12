import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const suffix = process.platform === "win32" ? ".exe" : "";
const localForge = resolve(root, `.tools/foundry/forge${suffix}`);
const localSolc = resolve(root, `.tools/solc${suffix}`);
const args = process.argv.slice(2);
if (["test", "build"].includes(args[0]) && existsSync(localSolc) && !args.includes("--use")) {
  args.push("--use", localSolc);
}
const result = spawnSync(existsSync(localForge) ? localForge : "forge", args, {
  cwd: resolve(root, "contracts"),
  stdio: "inherit",
});
if (result.error) {
  console.error(
    "Could not start Forge. Install Foundry and add forge to PATH, or place it in .tools/foundry.",
  );
  process.exit(1);
}
process.exit(result.status ?? 1);
