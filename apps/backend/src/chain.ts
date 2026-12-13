import { createPublicClient, decodeEventLog, getAddress, http, type Address, type Hex } from "viem";
import { baseSepolia, foundry } from "viem/chains";
import {
  factoryAbi,
  fundAbi,
  samePolicy,
  sharedFundAbi,
  treasuryAbi,
  type FundKind,
  type FundPolicy,
} from "@dfund/shared";

export const chain = process.env.DEMO_LOCAL === "1" ? foundry : baseSepolia;

export const rpcUrl =
  process.env.RPC_URL ??
  (process.env.DEMO_LOCAL === "1" ? "http://127.0.0.1:8545" : "https://sepolia.base.org");
export const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
/** The old TreasuryFactory. Kept as the fallback (05-app.md §2.1). */
export function factoryAddress(): Address {
  if (!process.env.FACTORY_ADDRESS) throw new Error("FACTORY_ADDRESS is required");
  return getAddress(process.env.FACTORY_ADDRESS);
}

export const fallbackMode = () => process.env.FALLBACK_MODE === "1";

export function sharedFactoryAddress(): Address | null {
  const value = process.env.SHARED_FACTORY_ADDRESS;
  return value ? getAddress(value) : null;
}

export function legacyFactoryAddress(): Address | null {
  const value = process.env.FACTORY_ADDRESS;
  return value ? getAddress(value) : null;
}

/** Fails start-up when the new factory is missing outside fallback mode (05-app.md §2.1). */
export function assertFactoryConfig() {
  if (!fallbackMode() && !sharedFactoryAddress())
    throw new Error("SHARED_FACTORY_ADDRESS is required unless FALLBACK_MODE=1");
}

/** Factory used to create new funds: the new one, or the old one in fallback mode. */
export function creationFactoryAddress(): Address | null {
  return fallbackMode() ? legacyFactoryAddress() : sharedFactoryAddress();
}

/** Factories whose deployments are accepted: the new one, plus the old one in fallback mode (R-06). */
export function acceptedFactories(): { address: Address; kind: FundKind }[] {
  const accepted: { address: Address; kind: FundKind }[] = [];
  const shared = sharedFactoryAddress();
  if (shared) accepted.push({ address: shared, kind: "shared" });
  const legacy = legacyFactoryAddress();
  if (legacy && fallbackMode()) accepted.push({ address: legacy, kind: "legacy" });
  return accepted;
}

export type ContractKind = "shared" | "legacy-club" | "legacy-plain";

/** 05-app.md §2.6: sharedFundVersion() = 1, else treasuryVersion() = 2, else the plain old fund. */
export async function detectContractKind(fund: Address): Promise<ContractKind> {
  const shared = await publicClient
    .readContract({ address: fund, abi: sharedFundAbi, functionName: "sharedFundVersion" })
    .catch(() => null);
  if (shared === 1n) return "shared";
  const treasury = await publicClient
    .readContract({ address: fund, abi: treasuryAbi, functionName: "treasuryVersion" })
    .catch(() => null);
  return treasury === 2n ? "legacy-club" : "legacy-plain";
}

export async function isSharedFund(fund: Address): Promise<boolean> {
  return (await detectContractKind(fund)) === "shared";
}

export type DeploymentCheck =
  { ok: true; factory: Address; kind: FundKind } | { ok: false; factory: null; kind: null };

const rejected: DeploymentCheck = { ok: false, factory: null, kind: null };

export async function verifyFundDeployment(input: {
  fundAddress: Address;
  transactionHash: Hex;
  owner: Address;
  name: string;
  members: Address[];
  threshold: number;
  votingDuration: number;
  policy: FundPolicy;
}): Promise<DeploymentCheck> {
  const receipt = await publicClient.getTransactionReceipt({ hash: input.transactionHash });
  if (receipt.status !== "success") return rejected;
  const transaction = await publicClient.getTransaction({ hash: input.transactionHash });
  if (transaction.from.toLowerCase() !== input.owner.toLowerCase()) return rejected;
  // The factory's own event proves who created the fund; `to` is the sender itself for an EIP-7702 account.
  const accepted = acceptedFactories().find((candidate) =>
    receipt.logs.some((log) => {
      if (log.address.toLowerCase() !== candidate.address.toLowerCase()) return false;
      try {
        const event = decodeEventLog({ abi: factoryAbi, data: log.data, topics: log.topics });
        return (
          event.eventName === "FundCreated" &&
          event.args.fund.toLowerCase() === input.fundAddress.toLowerCase() &&
          event.args.creator.toLowerCase() === input.owner.toLowerCase()
        );
      } catch {
        return false;
      }
    }),
  );
  if (!accepted) return rejected;
  const factory = accepted.address;
  const [name, members, threshold, votingDuration, token, factoryToken, rawPolicy] =
    await Promise.all([
      publicClient.readContract({ address: input.fundAddress, abi: fundAbi, functionName: "name" }),
      publicClient.readContract({
        address: input.fundAddress,
        abi: fundAbi,
        functionName: "members",
      }),
      publicClient.readContract({
        address: input.fundAddress,
        abi: fundAbi,
        functionName: "threshold",
      }),
      publicClient.readContract({
        address: input.fundAddress,
        abi: fundAbi,
        functionName: "votingDuration",
      }),
      publicClient.readContract({
        address: input.fundAddress,
        abi: fundAbi,
        functionName: "token",
      }),
      publicClient.readContract({ address: factory, abi: factoryAbi, functionName: "token" }),
      publicClient.readContract({
        address: input.fundAddress,
        abi: fundAbi,
        functionName: "policy",
      }),
    ]);
  const policy: FundPolicy = {
    largeSpendBps: Number(rawPolicy[0]),
    largeThreshold: Number(rawPolicy[1]),
    timelock: Number(rawPolicy[2]),
    vetoThreshold: Number(rawPolicy[3]),
  };
  const expected = input.members.map((member) => member.toLowerCase()).sort();
  const actual = members.map((member) => member.toLowerCase()).sort();
  const matches =
    name === input.name &&
    threshold === BigInt(input.threshold) &&
    votingDuration === BigInt(input.votingDuration) &&
    samePolicy(policy, input.policy) &&
    token.toLowerCase() === factoryToken.toLowerCase() &&
    expected.length === actual.length &&
    expected.every((member, index) => member === actual[index]);
  if (!matches) return rejected;
  // The kind is read from the fund itself, so a factory can never mislabel what it made.
  const kind: FundKind = (await isSharedFund(input.fundAddress)) ? "shared" : "legacy";
  if (kind !== accepted.kind) return rejected;
  return { ok: true, factory, kind };
}
