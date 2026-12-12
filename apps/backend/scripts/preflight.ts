import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, http } from "viem";
import { baseSepolia } from "viem/chains";
import { loadDeploymentEnv, runCli } from "./deploy-config.js";
import { readManifest } from "./base-sepolia.js";
import {
  deployChecks,
  deployRpcChecks,
  serverChecks,
  serverRpcChecks,
  type Check,
} from "./preflight-checks.js";

// `--deploy`: before B1 (infra/README.md B1.5). Default: before hosting the public server (P3).
// Add `--rpc` for live chain checks. Sends nothing in either mode.
runCli(async () => {
  const root = resolve(import.meta.dirname, "../../..");
  const deploy = process.argv.includes("--deploy");
  // The server check never loads .env.deployer: the deployer key must not reach the server.
  loadDeploymentEnv(root, process.env, deploy ? undefined : [".env.public"]);
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  const manifest = readManifest(
    resolve(root, process.env.DEPLOYMENT_FILE ?? "deployments/base-sepolia.json"),
  );
  const built = ["TreasuryTestUSD", "TreasuryFactory", "SharedFundFactory", "SharedFund"].every(
    (name) => existsSync(resolve(root, `contracts/out/${name}.sol/${name}.json`)),
  );
  const checks: Check[] = deploy
    ? deployChecks(process.env, { nodeMajor, built, manifest })
    : serverChecks(process.env, { nodeMajor, manifest });
  if (process.argv.includes("--rpc")) {
    const rpc = deploy ? process.env.DEPLOY_RPC_URL : process.env.RPC_URL;
    const client = createPublicClient({
      chain: baseSepolia,
      transport: http(rpc ?? "https://sepolia.base.org", { timeout: 10_000, retryCount: 0 }),
    });
    try {
      checks.push(
        ...(deploy
          ? await deployRpcChecks(client, process.env)
          : await serverRpcChecks(client, process.env, manifest)),
      );
    } catch {
      checks.push({ label: "RPC", ok: false, detail: "request failed; nothing is claimed" });
    }
  }
  for (const check of checks)
    console.log(`${check.ok ? "OK" : "MISSING"} ${check.label}: ${check.detail}`);
  const blocked = checks.filter((check) => !check.ok).length;
  console.log(
    blocked
      ? `NOT READY: ${blocked} problem(s). Nothing was deployed.`
      : deploy
        ? "Ready to deploy. Nothing was sent; run the deploy command next."
        : "Server settings pass. This is not proof of a public deployment; run deploy:verify after hosting.",
  );
  process.exitCode = blocked ? 1 : 0;
});
