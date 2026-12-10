// Run installed tools directly: no nested package-manager startup or shell required.
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");
const tool = (path) => resolve(root, path);
async function run(label, args, cwd = root, env = process.env) {
  console.log(`\n${label}`);
  const child = spawn(process.execPath, args, { cwd, env, stdio: "inherit" });
  const code = await new Promise((resolveExit, reject) => {
    child.once("error", reject);
    child.once("exit", resolveExit);
  });
  if (code !== 0) throw new Error(`${label} failed (exit ${code}).`);
}
try {
  const tsc = tool("node_modules/typescript/bin/tsc");
  // Consumers resolve the shared package's built exports, including on a fresh checkout.
  await run("Shared build", [tsc, "-p", "packages/shared/tsconfig.build.json"]);
  await run("Shared types", [tsc, "--noEmit", "-p", "packages/shared"]);
  await run("Backend types", [tsc, "--noEmit", "-p", "apps/backend"]);
  await run("Web types", [tsc, "-b", "apps/web"]);
  await run("Backend/shared lint", [tool("node_modules/eslint/bin/eslint.js"), "."]);
  await run("Web lint", [tool("node_modules/eslint/bin/eslint.js"), "."], tool("apps/web"));
  await run("Contract formatting", [tool("scripts/forge.mjs"), "fmt", "--check"]);
  await run("Formatting", [
    tool("node_modules/prettier/bin/prettier.cjs"),
    "--check",
    "--ignore-unknown",
    "apps",
    "packages",
    "infra",
    "scripts",
    ".github",
    "*.{json,yaml,js}",
  ]);
  for (const pkg of ["packages/shared", "apps/backend"]) {
    await run(
      `${pkg} tests`,
      [
        "--import",
        pathToFileURL(tool(`${pkg}/node_modules/tsx/dist/loader.mjs`)).href,
        "--test",
        "src/*.test.ts",
        ...(pkg === "apps/backend" ? ["scripts/*.test.ts"] : []),
      ],
      tool(pkg),
    );
  }
  await run("Web tests", ["--test", "tests/*.test.mjs"], tool("apps/web"));
  await run("Demo persistence tests", [
    "--test",
    "scripts/anvil-state.test.mjs",
    "scripts/demo-reset.test.mjs",
  ]);
  await run("Contract tests", [tool("scripts/forge.mjs"), "test"]);
  await run("Backend build", [tsc, "-p", "apps/backend/tsconfig.build.json"]);
  // Do not replace the bundle that an existing share.cmd process is serving.
  await run(
    "Web build",
    [
      tool("apps/web/node_modules/vite/bin/vite.js"),
      "build",
      "--outDir",
      tool(".demo/check-web"),
      "--emptyOutDir",
    ],
    tool("apps/web"),
    process.argv.includes("--share")
      ? { ...process.env, VITE_DEMO_LOCAL: "1", VITE_API_URL: "", VITE_RPC_URL: "/rpc" }
      : process.env,
  );
  console.log("\nAll checks passed. Live browser/chain checks run separately.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
