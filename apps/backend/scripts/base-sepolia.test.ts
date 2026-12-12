import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeAbiParameters, getAddress, type Abi, type Address, type Hex } from "viem";
import { chainProblem } from "./deploy-config.js";
import {
  checkRoles,
  constructorArgs,
  deployAll,
  manifestProblems,
  runtimeMatches,
  sourceHashOf,
  verificationTargets,
  type Artifact,
  type Artifacts,
  type DeployClients,
  type Manifest,
} from "./base-sepolia.js";
import { deployChecks, deployRpcChecks } from "./preflight-checks.js";

const deployer = "0x00000000000000000000000000000000000000d1" as Address;
const faucet = "0x00000000000000000000000000000000000000f1" as Address;
const member = "0x00000000000000000000000000000000000000a1" as Address;
// Anvil's first well-known test key: public, never holds value.
const testKey = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const artifact = (code: string, abi: Abi = []): Artifact => ({
  abi,
  bytecode: { object: `0x${code}` as Hex },
  deployedBytecode: { object: `0x${code}` as Hex },
});
const artifacts: Artifacts = {
  token: artifact("01"),
  factory: artifact("02"),
  sharedFactory: artifact("03"),
  fund: artifact("04"),
};

/** Clients that fail the test if anything is sent. */
function readOnlyClients(chainId: number): DeployClients & { sent: string[] } {
  const sent: string[] = [];
  return {
    sent,
    account: deployer,
    getChainId: async () => chainId,
    getCode: async () => "0x60",
    readContract: async () => faucet,
    waitForTransactionReceipt: async () => {
      throw new Error("no receipt expected");
    },
    deployContract: async () => {
      sent.push("deploy");
      throw new Error("must not deploy");
    },
    writeContract: async () => {
      sent.push("write");
      throw new Error("must not write");
    },
  };
}
const base = (overrides: Partial<Manifest> = {}): Manifest => ({
  chainId: 84532,
  network: "base-sepolia",
  status: "partial",
  sourceHash: sourceHashOf(artifacts),
  deployer,
  faucet,
  ...overrides,
});
const run = (clients: DeployClients, previous: Manifest | null) =>
  deployAll({
    clients,
    artifacts,
    faucet,
    member,
    previous,
    save: () => assert.fail("nothing may be saved"),
    log: () => undefined,
  });

test("mainnets and other chains are refused with a plain reason", () => {
  assert.match(chainProblem(8453) ?? "", /Base mainnet.*never to mainnet/);
  assert.match(chainProblem(1) ?? "", /Ethereum mainnet.*never to mainnet/);
  assert.match(chainProblem(31337) ?? "", /not chain 31337/);
  assert.equal(chainProblem(84532), null);
});

test("deploy sends nothing on a wrong chain", async () => {
  for (const chainId of [8453, 1, 31337]) {
    const clients = readOnlyClients(chainId);
    await assert.rejects(run(clients, null), /Base Sepolia \(84532\)/);
    assert.deepEqual(clients.sent, []);
  }
});

test("deploy refuses a record it must not continue", async () => {
  const cases: [Manifest, RegExp][] = [
    [base({ status: "complete" }), /complete; refusing/],
    [base({ sourceHash: `0x${"0".repeat(64)}` }), /Contracts changed/],
    [base({ deployer: member }), /another deployer/],
    [base({ faucet: member }), /another FAUCET_ADDRESS/],
    [base({ chainId: 31337 }), /not for 84532/],
  ];
  for (const [manifest, reason] of cases) {
    const clients = readOnlyClients(84532);
    await assert.rejects(run(clients, manifest), reason);
    assert.deepEqual(clients.sent, []);
  }
});

test("a recorded address without code stops the run instead of deploying beside it", async () => {
  const clients = { ...readOnlyClients(84532), getCode: async () => "0x" as Hex };
  await assert.rejects(run(clients, base({ tokenAddress: faucet })), /no code on this chain/);
});

test("wallet roles stay apart: faucet is not the deployer, member is neither", () => {
  assert.throws(() => checkRoles(deployer, deployer, member), /FAUCET_ADDRESS must differ/);
  assert.throws(() => checkRoles(deployer, faucet, faucet), /SAMPLE_FUND_MEMBER must differ/);
  assert.throws(() => checkRoles(deployer, faucet, deployer), /SAMPLE_FUND_MEMBER must differ/);
  assert.throws(() => checkRoles(deployer, undefined, member), /FAUCET_ADDRESS must be/);
  assert.throws(() => checkRoles(deployer, faucet, "0x1234"), /SAMPLE_FUND_MEMBER must be/);
  assert.deepEqual(checkRoles(deployer, faucet, member), {
    faucet: getAddress(faucet),
    member: getAddress(member),
  });
});

test("preflight on a wrong chain reports one problem and reads no balance", async () => {
  let balanceRead = false;
  const client = {
    getChainId: async () => 8453,
    getGasPrice: async () => 1n,
    getBalance: async () => {
      balanceRead = true;
      return 0n;
    },
  };
  const checks = await deployRpcChecks(client, { DEPLOYER_PRIVATE_KEY: testKey });
  assert.equal(checks.length, 1);
  assert.equal(checks[0]?.ok, false);
  assert.match(checks[0]?.detail ?? "", /never to mainnet/);
  assert.equal(balanceRead, false);
});

test("preflight asks for enough test ETH at the current gas price", async () => {
  const client = {
    getChainId: async () => 84532,
    getGasPrice: async () => 1_000_000n,
    getBalance: async () => 29_999_999_999_999n,
  };
  const checks = await deployRpcChecks(client, { DEPLOYER_PRIVATE_KEY: testKey });
  assert.equal(checks.find((check) => check.label === "Deployer gas")?.ok, false);
  client.getBalance = async () => 30_000_000_000_000n;
  const enough = await deployRpcChecks(client, { DEPLOYER_PRIVATE_KEY: testKey });
  assert.ok(enough.every((check) => check.ok));
});

test("deploy preflight flags missing inputs without printing the key", () => {
  const failing = (env: Record<string, string>) =>
    deployChecks(env, { nodeMajor: 24, built: true, manifest: null })
      .filter((check) => !check.ok)
      .map((check) => check.label);
  assert.deepEqual(failing({}), [
    "Deployer wallet",
    "Faucet wallet",
    "Sample fund member",
    "Basescan key",
  ]);
  const ready = {
    DEPLOYER_PRIVATE_KEY: testKey,
    FAUCET_ADDRESS: faucet,
    SAMPLE_FUND_MEMBER: member,
    ETHERSCAN_API_KEY: "fixture",
  };
  assert.deepEqual(failing(ready), []);
  const checks = deployChecks(ready, { nodeMajor: 24, built: true, manifest: null });
  assert.ok(checks.every((check) => !check.detail.includes(testKey.slice(2))));
  const complete = deployChecks(ready, {
    nodeMajor: 24,
    built: false,
    manifest: base({ status: "complete" }),
  });
  assert.deepEqual(
    complete.filter((check) => !check.ok).map((check) => check.label),
    ["Contracts built", "Deployment record"],
  );
});

test("a partial record is not usable by the server or the verifier", () => {
  assert.deepEqual(manifestProblems(null), ["no deployment record"]);
  const problems = manifestProblems(base());
  assert.ok(problems.includes("deployment is not complete; rerun deploy"));
  assert.ok(problems.includes("sample fund is missing"));
  assert.throws(() => verificationTargets(base(), artifacts), /not complete/);
});

test("bytecode comparison ignores immutable slots only", () => {
  const built: Artifact = {
    abi: [],
    bytecode: { object: "0x00" },
    deployedBytecode: {
      object: "0xaa0000bb",
      immutableReferences: { "1": [{ start: 1, length: 2 }] },
    },
  };
  assert.equal(runtimeMatches("0xaa1234bb", built), true);
  assert.equal(runtimeMatches("0xab1234bb", built), false);
  assert.equal(runtimeMatches("0xaa1234", built), false);
  assert.equal(runtimeMatches(undefined, built), false);
});

test("constructor arguments are encoded the way Basescan expects", () => {
  const abi = [
    {
      type: "constructor",
      inputs: [{ name: "creditIssuer", type: "address" }],
      stateMutability: "nonpayable",
    },
  ] as const;
  assert.equal(
    constructorArgs(artifact("01", abi as unknown as Abi), [faucet]),
    encodeAbiParameters([{ type: "address" }], [faucet]),
  );
  assert.equal(constructorArgs(artifact("01"), []), "0x");
});
