// Builds the web app for Base Sepolia and uploads it with the API proxy to Cloudflare Pages (infra/README.md P4).
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const here = import.meta.dirname;
const root = resolve(here, "../..");
const dist = resolve(root, "apps/web/dist");
const shell = process.platform === "win32";
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: "inherit", shell, ...options });
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed`);
}
try {
  const config = readFileSync(resolve(here, "wrangler.toml"), "utf8");
  const backend = config.match(/^BACKEND_ORIGIN\s*=\s*"([^"]+)"/m)?.[1] ?? "";
  const url = URL.canParse(backend) ? new URL(backend) : null;
  if (
    !url ||
    url.protocol !== "https:" ||
    url.pathname !== "/" ||
    url.hostname.includes("replace-me")
  )
    throw new Error(
      "Set BACKEND_ORIGIN in infra/cloudflare/wrangler.toml to the Render https address",
    );
  // A public build never talks to the local Anvil chain or the share-mode /rpc path.
  const env = { ...process.env, VITE_API_URL: "" };
  for (const name of ["VITE_DEMO_LOCAL", "VITE_RPC_URL"]) delete env[name];
  if (process.env.PUBLIC_RPC_URL) env.VITE_RPC_URL = process.env.PUBLIC_RPC_URL;
  run("pnpm", ["--filter", "@dfund/shared", "build"], { cwd: root, env });
  run("pnpm", ["--filter", "@dfund/web", "build"], { cwd: root, env });
  if (!existsSync(resolve(dist, "index.html")))
    throw new Error("apps/web/dist/index.html is missing");
  // Static files skip the Function, so they never count against the daily Functions quota.
  const files = readdirSync(dist, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !["index.html", "_routes.json"].includes(entry.name))
    .map((entry) => `/${entry.name}`);
  const routes = { version: 1, include: ["/*"], exclude: ["/assets/*", ...files] };
  writeFileSync(resolve(dist, "_routes.json"), JSON.stringify(routes, null, 2) + "\n");
  // npx refuses inside this repo (devEngines asks for pnpm), so wrangler runs through pnpm dlx.
  run("pnpm", ["dlx", "wrangler@4", "pages", "deploy", "--branch", "main"], { cwd: here });
  console.log(
    `Deployed. API calls go to ${url.origin}. Next: verify with deploy:verify (infra/README.md P6).`,
  );
} catch (error) {
  console.error(`STOPPED: ${error.message}`);
  process.exitCode = 1;
}
