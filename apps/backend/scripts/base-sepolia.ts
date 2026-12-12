import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  decodeEventLog,
  encodeAbiParameters,
  getAddress,
  isAddress,
  keccak256,
  zeroAddress,
  type Abi,
  type AbiParameter,
  type Address,
  type Hex,
} from "viem";
import { BASE_SEPOLIA_ID } from "./deploy-config.js";

/** B1 (plan-1112 07 §5 S5): what the public network needs, deployed in one run like deploy-local.ts. */
export type Artifact = {
  abi: Abi;
  bytecode: { object: Hex };
  deployedBytecode: {
    object: Hex;
    immutableReferences?: Record<string, { start: number; length: number }[]>;
  };
};
export type Artifacts = {
  token: Artifact;
  factory: Artifact;
  sharedFactory: Artifact;
  fund: Artifact;
};

export function readArtifacts(root: string): Artifacts {
  const read = (name: string) => {
    const file = resolve(root, `contracts/out/${name}.sol/${name}.json`);
    if (!existsSync(file)) throw new Error(`Missing ${name} build output. Run forge build first`);
    return JSON.parse(readFileSync(file, "utf8")) as Artifact;
  };
  return {
    token: read("TreasuryTestUSD"),
    factory: read("TreasuryFactory"),
    sharedFactory: read("SharedFundFactory"),
    fund: read("SharedFund"),
  };
}

/** Same hash as deploy-local.ts: each factory's creation code embeds its fund's. */
export const sourceHashOf = (a: Artifacts) =>
  keccak256(
    `${a.token.bytecode.object}${a.factory.bytecode.object.slice(2)}${a.sharedFactory.bytecode.object.slice(2)}` as Hex,
  );

export type SampleFund = {
  address: Address;
  hash: Hex;
  name: string;
  members: Address[];
  threshold: number;
  votingDuration: number;
  policy: {
    largeSpendBps: number;
    largeThreshold: number;
    timelock: number;
    vetoThreshold: number;
  };
};
export type Manifest = {
  chainId: number;
  network: "base-sepolia";
  status: "partial" | "complete";
  sourceHash: Hex;
  deployer: Address;
  faucet: Address;
  startBlock?: string;
  tokenAddress?: Address;
  tokenHash?: Hex;
  factoryAddress?: Address;
  factoryHash?: Hex;
  sharedFactoryAddress?: Address;
  sharedFactoryHash?: Hex;
  sampleFund?: SampleFund;
  verified?: Record<string, string>;
  completedAt?: string;
};

/** Two members, strict majority, 1 h vote, 2 min wait: valid for SharedFund (03-contract.md §2). */
export function sampleFundConfig(deployer: Address, member: Address) {
  return {
    name: "Quỹ mẫu DFund (Base Sepolia)",
    members: [deployer, member],
    threshold: 2,
    votingDuration: 3600,
    policy: { largeSpendBps: 0, largeThreshold: 0, timelock: 120, vetoThreshold: 0 },
  };
}

/** Wallet roles stay apart: the server's faucet key must never be a fund member (R-74). */
export function checkRoles(
  deployer: Address,
  faucet: string | undefined,
  member: string | undefined,
) {
  if (!faucet || !isAddress(faucet) || faucet === zeroAddress)
    throw new Error("FAUCET_ADDRESS must be the server test wallet's address");
  if (!member || !isAddress(member) || member === zeroAddress)
    throw new Error(
      "SAMPLE_FUND_MEMBER must be the address of a second member for the sample fund",
    );
  const [d, f, m] = [deployer, faucet, member].map((value) => value.toLowerCase());
  if (f === d) throw new Error("FAUCET_ADDRESS must differ from the deployer wallet");
  if (m === d || m === f)
    throw new Error("SAMPLE_FUND_MEMBER must differ from the deployer and the faucet wallet");
  return { faucet: getAddress(faucet), member: getAddress(member) };
}

export function readManifest(file: string): Manifest | null {
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, "utf8")) as Manifest;
}

/** Write through a temporary file so a crash never leaves half a JSON document. */
export function writeManifest(file: string, manifest: Manifest) {
  writeFileSync(`${file}.tmp`, JSON.stringify(manifest, null, 2) + "\n");
  renameSync(`${file}.tmp`, file);
}

/** Problems that make a manifest unusable for the server or for verification; empty when complete. */
export function manifestProblems(manifest: Partial<Manifest> | null): string[] {
  if (!manifest) return ["no deployment record"];
  const problems: string[] = [];
  if (manifest.chainId !== BASE_SEPOLIA_ID) problems.push("record is not for Base Sepolia (84532)");
  if (manifest.status !== "complete") problems.push("deployment is not complete; rerun deploy");
  for (const key of ["tokenAddress", "factoryAddress", "sharedFactoryAddress"] as const)
    if (typeof manifest[key] !== "string" || !isAddress(manifest[key] as string))
      problems.push(`${key} is missing`);
  if (!manifest.sampleFund || !isAddress(manifest.sampleFund.address))
    problems.push("sample fund is missing");
  return problems;
}

type Receipt = {
  status: "success" | "reverted";
  contractAddress?: Address | null;
  blockNumber: bigint;
  logs: readonly { address: Address; data: Hex; topics: readonly Hex[] }[];
};
export type DeployClients = {
  account: Address;
  getChainId(): Promise<number>;
  getCode(input: { address: Address }): Promise<Hex | undefined>;
  readContract(input: {
    address: Address;
    abi: Abi;
    functionName: string;
    args?: readonly unknown[];
  }): Promise<unknown>;
  waitForTransactionReceipt(input: { hash: Hex }): Promise<Receipt>;
  deployContract(input: { abi: Abi; bytecode: Hex; args: readonly unknown[] }): Promise<Hex>;
  writeContract(input: {
    address: Address;
    abi: Abi;
    functionName: string;
    args: readonly unknown[];
  }): Promise<Hex>;
};

/**
 * Deploys tUSD, TreasuryFactory and SharedFundFactory together (plan-1112 O5), then one sample fund.
 * Resumable: each finished step is saved, and a rerun skips steps whose contract has code.
 */
export async function deployAll(input: {
  clients: DeployClients;
  artifacts: Artifacts;
  faucet: Address;
  member: Address;
  previous: Manifest | null;
  save(manifest: Manifest): void;
  log(message: string): void;
}) {
  const { clients, artifacts, faucet, member, save, log } = input;
  if ((await clients.getChainId()) !== BASE_SEPOLIA_ID)
    throw new Error("RPC must point to Base Sepolia (84532); no deployment was sent");
  const sourceHash = sourceHashOf(artifacts);
  const previous = input.previous;
  if (previous) {
    if (previous.chainId !== BASE_SEPOLIA_ID) throw new Error("Deployment record is not for 84532");
    if (previous.status === "complete")
      throw new Error("Deployment record is complete; refusing to deploy a second set");
    if (previous.sourceHash !== sourceHash)
      throw new Error("Contracts changed since the partial deployment; move the record away first");
    if (previous.deployer.toLowerCase() !== clients.account.toLowerCase())
      throw new Error("The partial deployment used another deployer wallet");
    if (previous.faucet.toLowerCase() !== faucet.toLowerCase())
      throw new Error("The partial deployment used another FAUCET_ADDRESS");
  }
  const manifest: Manifest = previous ?? {
    chainId: BASE_SEPOLIA_ID,
    network: "base-sepolia",
    status: "partial",
    sourceHash,
    deployer: clients.account,
    faucet,
  };
  const hasCode = async (address: Address) =>
    ((await clients.getCode({ address })) ?? "0x") !== "0x";
  async function step(
    label: string,
    addressKey: "tokenAddress" | "factoryAddress" | "sharedFactoryAddress",
    hashKey: "tokenHash" | "factoryHash" | "sharedFactoryHash",
    artifact: Artifact,
    args: readonly unknown[],
  ) {
    const known = manifest[addressKey];
    if (known) {
      if (!(await hasCode(known)))
        throw new Error(`${label} in the record has no code on this chain; the record is stale`);
      log(`${label}: already deployed at ${known}`);
      return known;
    }
    const hash = await clients.deployContract({
      abi: artifact.abi,
      bytecode: artifact.bytecode.object,
      args,
    });
    log(`${label}: sent ${hash}`);
    const receipt = await clients.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success" || !receipt.contractAddress)
      throw new Error(`${label} deployment failed`);
    manifest[addressKey] = getAddress(receipt.contractAddress);
    manifest[hashKey] = hash;
    manifest.startBlock ??= receipt.blockNumber.toString();
    save(manifest);
    log(`${label}: ${receipt.contractAddress}`);
    return getAddress(receipt.contractAddress);
  }
  const token = await step("TreasuryTestUSD", "tokenAddress", "tokenHash", artifacts.token, [
    faucet,
  ]);
  const issuer = (await clients.readContract({
    address: token,
    abi: artifacts.token.abi,
    functionName: "issuer",
  })) as Address;
  if (issuer.toLowerCase() !== faucet.toLowerCase())
    throw new Error("tUSD issuer is not FAUCET_ADDRESS; the record does not match");
  const factory = await step(
    "TreasuryFactory",
    "factoryAddress",
    "factoryHash",
    artifacts.factory,
    [token],
  );
  const sharedFactory = await step(
    "SharedFundFactory",
    "sharedFactoryAddress",
    "sharedFactoryHash",
    artifacts.sharedFactory,
    [token],
  );
  for (const [label, address] of [
    ["TreasuryFactory", factory],
    ["SharedFundFactory", sharedFactory],
  ] as const) {
    const used = (await clients.readContract({
      address,
      abi: artifacts.sharedFactory.abi,
      functionName: "token",
    })) as Address;
    if (used.toLowerCase() !== token.toLowerCase())
      throw new Error(`${label} uses another token; the record does not match`);
  }
  if (manifest.sampleFund) {
    if (!(await hasCode(manifest.sampleFund.address)))
      throw new Error("Sample fund in the record has no code on this chain; the record is stale");
    log(`Sample fund: already created at ${manifest.sampleFund.address}`);
  } else {
    const config = sampleFundConfig(clients.account, member);
    const hash = await clients.writeContract({
      address: sharedFactory,
      abi: artifacts.sharedFactory.abi,
      functionName: "createFund",
      args: [config.name, config.members, config.threshold, config.votingDuration, config.policy],
    });
    log(`Sample fund: sent ${hash}`);
    const receipt = await clients.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error("Sample fund creation failed");
    const fund = createdFundOf(receipt.logs, sharedFactory, artifacts.sharedFactory.abi);
    if (!fund) throw new Error("Sample fund creation emitted no FundCreated event");
    manifest.sampleFund = { address: fund, hash, ...config };
    log(`Sample fund: ${fund}`);
  }
  manifest.status = "complete";
  manifest.completedAt = new Date().toISOString();
  save(manifest);
  return manifest;
}

export function createdFundOf(logs: Receipt["logs"], factory: Address, abi: Abi): Address | null {
  for (const log of logs) {
    if (log.address.toLowerCase() !== factory.toLowerCase()) continue;
    try {
      const event = decodeEventLog({ abi, data: log.data, topics: [...log.topics] as [Hex] });
      if (event.eventName === "FundCreated")
        return getAddress((event.args as unknown as { fund: Address }).fund);
    } catch {
      /* not a factory event */
    }
  }
  return null;
}

/** ABI-encoded constructor arguments, as Basescan needs them for verification. */
export function constructorArgs(artifact: Artifact, args: readonly unknown[]): Hex {
  const constructor = artifact.abi.find((item) => item.type === "constructor") as
    { inputs: readonly AbiParameter[] } | undefined;
  if (!constructor) return "0x";
  return encodeAbiParameters(constructor.inputs, args);
}

/** What to verify on Basescan, with the arguments each contract was created with. */
export function verificationTargets(manifest: Manifest, artifacts: Artifacts) {
  if (manifestProblems(manifest).length) throw new Error("Deployment record is not complete");
  const fund = manifest.sampleFund as SampleFund;
  return [
    {
      label: "TreasuryTestUSD",
      address: manifest.tokenAddress as Address,
      source: "src/TreasuryTestUSD.sol:TreasuryTestUSD",
      artifact: artifacts.token,
      args: constructorArgs(artifacts.token, [manifest.faucet]),
    },
    {
      label: "TreasuryFactory",
      address: manifest.factoryAddress as Address,
      source: "src/TreasuryFactory.sol:TreasuryFactory",
      artifact: artifacts.factory,
      args: constructorArgs(artifacts.factory, [manifest.tokenAddress]),
    },
    {
      label: "SharedFundFactory",
      address: manifest.sharedFactoryAddress as Address,
      source: "src/shared/SharedFundFactory.sol:SharedFundFactory",
      artifact: artifacts.sharedFactory,
      args: constructorArgs(artifacts.sharedFactory, [manifest.tokenAddress]),
    },
    {
      label: "SharedFund (sample)",
      address: fund.address,
      source: "src/shared/SharedFund.sol:SharedFund",
      artifact: artifacts.fund,
      args: constructorArgs(artifacts.fund, [
        fund.name,
        manifest.tokenAddress,
        fund.members,
        BigInt(fund.threshold),
        BigInt(fund.votingDuration),
        fund.policy,
      ]),
    },
  ];
}

/** Compares on-chain runtime code with the build, ignoring immutable slots; same check Basescan makes. */
export function runtimeMatches(onChain: Hex | undefined, artifact: Artifact) {
  const expected = artifact.deployedBytecode.object.slice(2).toLowerCase().split("");
  const actual = (onChain ?? "0x").slice(2).toLowerCase().split("");
  if (expected.length === 0 || expected.length !== actual.length) return false;
  for (const ranges of Object.values(artifact.deployedBytecode.immutableReferences ?? {}))
    for (const { start, length } of ranges)
      for (let i = start * 2; i < (start + length) * 2; i++) actual[i] = expected[i] as string;
  return actual.join("") === expected.join("");
}

export const explorerAddress = (address: Address) =>
  `https://sepolia.basescan.org/address/${address}#code`;
