import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, http, isAddress, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { loadDeploymentEnv } from "./deploy-config.js";
import { readManifest } from "./base-sepolia.js";
import { deployChecks, deployRpcChecks, type Check } from "./preflight-checks.js";
const root = resolve(import.meta.dirname, "../../..");
loadDeploymentEnv(root);
const nodeMajor = Number(process.versions.node.split(".")[0]);

/** `--deploy`: checks before B1 (infra/README.md step 2). Sends nothing. */
async function deployPreflight() {
  const manifest = readManifest(
    resolve(root, process.env.DEPLOYMENT_FILE ?? "deployments/base-sepolia.json"),
  );
  const built = ["TreasuryTestUSD", "TreasuryFactory", "SharedFundFactory", "SharedFund"].every(
    (name) => existsSync(resolve(root, `contracts/out/${name}.sol/${name}.json`)),
  );
  const checks: Check[] = deployChecks(process.env, { nodeMajor, built, manifest });
  if (process.argv.includes("--rpc")) {
    const client = createPublicClient({
      chain: baseSepolia,
      transport: http(process.env.DEPLOY_RPC_URL ?? "https://sepolia.base.org", {
        timeout: 10_000,
        retryCount: 0,
      }),
    });
    try {
      checks.push(...(await deployRpcChecks(client, process.env)));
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
      : "Ready to deploy. Nothing was sent; run the deploy command next.",
  );
  process.exitCode = blocked ? 1 : 0;
}

if (process.argv.includes("--deploy")) await deployPreflight();
else await serverPreflight();

/** Default: checks before hosting the public server. */
async function serverPreflight() {
  let blocked = 0;
  function check(label: string, ok: boolean, detail: string) {
    if (!ok) blocked++;
    console.log(`${ok ? "OK" : "MISSING"} ${label}: ${detail}`);
  }
  check("Node", Number(process.versions.node.split(".")[0]) >= 24, "Node 24 or newer required");
  let remoteDatabase = false;
  try {
    const url = new URL(process.env.DATABASE_URL ?? "");
    remoteDatabase =
      ["postgres:", "postgresql:"].includes(url.protocol) &&
      !["localhost", "127.0.0.1", "::1", "[::1]"].includes(url.hostname);
  } catch {
    /* reported below */
  }
  check(
    "Database",
    remoteDatabase,
    remoteDatabase
      ? "remote PostgreSQL configured"
      : "remote persistent PostgreSQL URL required (current local database cannot serve the public demo)",
  );
  const factory = process.env.FACTORY_ADDRESS;
  check(
    "Factory",
    Boolean(factory && isAddress(factory)),
    factory && isAddress(factory)
      ? "address configured"
      : "Base Sepolia V2 factory address required",
  );
  const sponsor = process.env.RELAYER_PRIVATE_KEY;
  check(
    "Sponsor",
    Boolean(sponsor && /^0x[0-9a-fA-F]{64}$/.test(sponsor)),
    sponsor
      ? "key configured; issuer match still needs online verification"
      : "test-token issuer / vote sponsor key required",
  );
  const recordPath = resolve(root, "deployments/base-sepolia.json");
  let record: { chainId: number; factoryAddress: string; tokenAddress: string } | null = null;
  if (existsSync(recordPath)) {
    try {
      record = JSON.parse(readFileSync(recordPath, "utf8"));
    } catch {
      /* invalid record reported below */
    }
  }
  const validRecord = Boolean(
    record?.chainId === 84532 &&
    typeof record.factoryAddress === "string" &&
    isAddress(record.factoryAddress) &&
    typeof record.tokenAddress === "string" &&
    isAddress(record.tokenAddress),
  );
  check(
    "Deployment record",
    validRecord,
    validRecord ? "V2 deployment record found" : "no valid Base Sepolia deployment record",
  );
  if (validRecord && record && factory)
    check(
      "Factory match",
      record.factoryAddress.toLowerCase() === factory.toLowerCase(),
      "server factory must match the deployment record",
    );
  check(
    "Frontend build",
    existsSync(resolve(root, "apps/web/dist/index.html")),
    "run the public frontend build before hosting",
  );
  check(
    "Backend build",
    existsSync(resolve(root, "apps/backend/dist/bootstrap.js")),
    "run the backend build before hosting",
  );
  console.log(
    "Hosting authorization must be supplied by an existing connected account; this check does not create services or deploy.",
  );
  if (process.argv.includes("--rpc")) {
    const client = createPublicClient({
      chain: baseSepolia,
      transport: http(process.env.RPC_URL ?? "https://sepolia.base.org", {
        timeout: 5000,
        retryCount: 0,
      }),
    });
    try {
      check("RPC network", (await client.getChainId()) === 84532, "RPC must report Base Sepolia");
      const key = process.env.DEPLOYER_PRIVATE_KEY;
      if (key && /^0x[0-9a-fA-F]{64}$/.test(key)) {
        const address = privateKeyToAccount(key as Hex).address;
        check(
          "Deployer gas",
          (await client.getBalance({ address })) > 0n,
          "deployer must have Base Sepolia test ETH",
        );
      }
      if (validRecord && record) {
        check(
          "Factory contract",
          ((await client.getCode({ address: record.factoryAddress as Hex })) ?? "0x") !== "0x",
          "factory must have on-chain code",
        );
        if (sponsor) {
          const issuer = await client.readContract({
            address: record.tokenAddress as Hex,
            abi: [
              {
                type: "function",
                name: "issuer",
                stateMutability: "view",
                inputs: [],
                outputs: [{ type: "address" }],
              },
            ],
            functionName: "issuer",
          });
          check(
            "Token issuer",
            issuer.toLowerCase() === privateKeyToAccount(sponsor as Hex).address.toLowerCase(),
            "sponsor must match the token's issuer",
          );
        }
      }
    } catch {
      blocked++;
      console.log(
        "UNVERIFIED RPC checks: request failed or network access unavailable; no balance or contract claim is made.",
      );
    }
  }
  console.log(
    blocked
      ? `NOT READY: ${blocked} missing/unverified prerequisites. No deployment was performed.`
      : "Local prerequisites pass. This is not proof of public deployment; run the live checks after hosting.",
  );
  process.exitCode = blocked ? 1 : 0;
}
