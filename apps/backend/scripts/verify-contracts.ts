import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { createPublicClient, http } from "viem";
import { baseSepolia } from "viem/chains";
import { chainProblem, loadDeploymentEnv, runCli } from "./deploy-config.js";
import {
  explorerAddress,
  manifestProblems,
  readArtifacts,
  readManifest,
  runtimeMatches,
  sourceHashOf,
  verificationTargets,
  writeManifest,
} from "./base-sepolia.js";

// B1: publishes the source of every deployed contract on Basescan. --dry-run checks without the API key.
runCli(async () => {
  const root = resolve(import.meta.dirname, "../../..");
  loadDeploymentEnv(root);
  const dryRun = process.argv.includes("--dry-run");
  const file = resolve(root, process.env.DEPLOYMENT_FILE ?? "deployments/base-sepolia.json");
  const manifest = readManifest(file);
  const problems = manifestProblems(manifest);
  if (!manifest || problems.length) throw new Error(`Cannot verify: ${problems.join("; ")}`);
  const artifacts = readArtifacts(root);
  if (sourceHashOf(artifacts) !== manifest.sourceHash)
    throw new Error("contracts/out differs from the deployed build; check out the deployed commit");
  const client = createPublicClient({
    chain: baseSepolia,
    transport: http(process.env.DEPLOY_RPC_URL ?? "https://sepolia.base.org", { timeout: 30_000 }),
  });
  const problem = chainProblem(await client.getChainId());
  if (problem) throw new Error(problem);
  const apiKey = process.env.ETHERSCAN_API_KEY;
  if (!dryRun && !apiKey) throw new Error("ETHERSCAN_API_KEY is required (Etherscan API V2 key)");
  const verified: Record<string, string> = { ...manifest.verified };
  let failed = 0;
  for (const target of verificationTargets(manifest, artifacts)) {
    if (!runtimeMatches(await client.getCode({ address: target.address }), target.artifact)) {
      failed++;
      console.error(
        `MISMATCH ${target.label} ${target.address}: on-chain code differs from the build`,
      );
      continue;
    }
    const args = [
      "verify-contract",
      target.address,
      target.source,
      "--root",
      resolve(root, "contracts"),
      "--chain",
      "84532",
      ...(target.args === "0x" ? [] : ["--constructor-args", target.args]),
    ];
    if (dryRun) {
      const run = spawnSync("forge", [...args, "--show-standard-json-input"], {
        encoding: "utf8",
        env: { ...process.env, ETHERSCAN_API_KEY: "" },
        maxBuffer: 64 * 1024 * 1024,
      });
      const ok = run.status === 0 && run.stdout.trimStart().startsWith('{"language":"Solidity"');
      if (!ok) failed++;
      console.log(
        `${ok ? "READY" : "FAILED"} ${target.label} ${target.address}: bytecode matches the build; source input built`,
      );
      continue;
    }
    // The key travels in the environment only, so it never shows in the process list.
    const run = spawnSync("forge", [...args, "--watch", "--retries", "20", "--delay", "15"], {
      stdio: "inherit",
      env: { ...process.env, ETHERSCAN_API_KEY: apiKey },
    });
    if (run.status !== 0) {
      failed++;
      console.error(
        `FAILED ${target.label}: rerun this script later; Basescan may still be indexing`,
      );
      continue;
    }
    verified[target.label] = explorerAddress(target.address);
    console.log(`VERIFIED ${target.label}: ${verified[target.label]}`);
  }
  if (!dryRun) writeManifest(file, { ...manifest, verified });
  console.log(
    failed
      ? `${failed} contract(s) not ready or not verified.`
      : dryRun
        ? "Dry run passed: all contracts match the build. Nothing was sent to Basescan."
        : "All contracts verified on Basescan.",
  );
  process.exitCode = failed ? 1 : 0;
});
