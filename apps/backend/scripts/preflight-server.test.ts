import assert from "node:assert/strict";
import { test } from "node:test";
import type { Address, Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { Manifest } from "./base-sepolia.js";
import { serverChecks, serverRpcChecks } from "./preflight-checks.js";

// ADR-014: what the public server must and must not have. Anvil's public test keys only.
const faucetKey = "0x2a871d0798f97d79848a013d4936a73bf4cc922c825d33c1cf7073dff6d409c6";
const deployerKey = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const faucet = privateKeyToAccount(faucetKey).address;
const at = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as Address;
const manifest: Manifest = {
  chainId: 84532,
  network: "base-sepolia",
  status: "complete",
  sourceHash: `0x${"1".repeat(64)}`,
  deployer: privateKeyToAccount(deployerKey).address,
  faucet,
  tokenAddress: at(1),
  factoryAddress: at(2),
  sharedFactoryAddress: at(3),
  sampleFund: {
    address: at(4),
    hash: `0x${"2".repeat(64)}`,
    name: "Sample",
    members: [at(5), at(6)],
    threshold: 2,
    votingDuration: 3600,
    policy: { largeSpendBps: 0, largeThreshold: 0, timelock: 120, vetoThreshold: 0 },
  },
};
const ready = {
  DATABASE_URL:
    "postgresql://postgres.ref:pw@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?uselibpqcompat=true&sslmode=require",
  FACTORY_ADDRESS: at(2),
  SHARED_FACTORY_ADDRESS: at(3),
  FAUCET_PRIVATE_KEY: faucetKey,
  WEB_ORIGIN: "https://dfund.pages.dev",
  NODE_ENV: "production",
  PROXY_SECRET: "p".repeat(43),
};
const failing = (env: Record<string, string | undefined>, record: Manifest | null = manifest) =>
  serverChecks(env, { nodeMajor: 24, manifest: record })
    .filter((check) => !check.ok)
    .map((check) => check.label);

test("each unsafe or missing server setting is named", () => {
  assert.deepEqual(failing({ ...ready, RELAYER_PRIVATE_KEY: deployerKey }), ["Relayer off"]);
  assert.deepEqual(failing({ ...ready, DEPLOYER_PRIVATE_KEY: deployerKey }), [
    "Deployer key stays off the server",
  ]);
  assert.deepEqual(failing({ ...ready, FAUCET_PRIVATE_KEY: deployerKey }), [
    "Faucet key",
    "Deployer key stays off the server",
  ]);
  for (const flag of ["DEMO_SHARE", "FALLBACK_MODE"])
    assert.deepEqual(failing({ ...ready, [flag]: "1" }), ["Demo modes off"]);
  assert.deepEqual(failing({ ...ready, DEMO_LOCAL: "1" }), ["Demo modes off", "Proxy secret"]);
  assert.deepEqual(failing({ ...ready, DATABASE_URL: "postgresql://u:p@localhost:5432/db" }), [
    "Database",
  ]);
  assert.deepEqual(
    failing({ ...ready, DATABASE_URL: "postgresql://u:p@db.example.com:5432/postgres" }),
    ["Database"],
  );
  assert.deepEqual(failing({ ...ready, WEB_ORIGIN: "http://dfund.pages.dev" }), ["Web origin"]);
  assert.deepEqual(failing({ ...ready, SHARED_FACTORY_ADDRESS: at(9) }), ["Factories"]);
  assert.deepEqual(failing({ ...ready, FAUCET_DAILY_CAP: "0" }), ["Faucet limits"]);
  assert.deepEqual(failing({ ...ready, FAUCET_PRIVATE_KEY: undefined }), ["Faucet key"]);
  for (const value of [undefined, "short"])
    assert.deepEqual(failing({ ...ready, PROXY_SECRET: value }), ["Proxy secret"]);
  assert.deepEqual(failing({ ...ready, SERVE_WEB: "1" }), ["Proxy secret"]);
  assert.deepEqual(failing(ready, { ...manifest, status: "partial" }), [
    "Deployment record",
    "Factories",
  ]);
  assert.deepEqual(failing(ready), []);
});

test("server checks never print a key", () => {
  const text = JSON.stringify(
    serverChecks({ ...ready, RELAYER_PRIVATE_KEY: deployerKey }, { nodeMajor: 24, manifest }),
  );
  assert.ok(!text.includes(faucetKey.slice(2)) && !text.includes(deployerKey.slice(2)));
  assert.ok(!text.includes(ready.PROXY_SECRET));
});

function chain(chainId: number, issuer: Address, faucetBalance: bigint) {
  const reads: string[] = [];
  return {
    reads,
    client: {
      getChainId: async () => chainId,
      getCode: async () => {
        reads.push("code");
        return "0x60" as Hex;
      },
      readContract: async () => {
        reads.push("issuer");
        return issuer;
      },
      getBalance: async () => {
        reads.push("balance");
        return faucetBalance;
      },
    },
  };
}

test("live server checks stop at a wrong chain and compare the on-chain issuer", async () => {
  const wrong = chain(8453, faucet, 10n ** 18n);
  const stopped = await serverRpcChecks(wrong.client, ready, manifest);
  assert.equal(stopped.length, 1);
  assert.match(stopped[0]?.detail ?? "", /never to mainnet/);
  assert.deepEqual(wrong.reads, []);
  const otherIssuer = await serverRpcChecks(
    chain(84532, at(7), 10n ** 18n).client,
    ready,
    manifest,
  );
  assert.equal(otherIssuer.find((check) => check.label === "Token issuer")?.ok, false);
  const empty = await serverRpcChecks(chain(84532, faucet, 0n).client, ready, manifest);
  assert.equal(empty.find((check) => check.label === "Faucet balance")?.ok, false);
  const good = await serverRpcChecks(chain(84532, faucet, 10n ** 17n).client, ready, manifest);
  assert.ok(good.every((check) => check.ok));
});
