import { getAddress, type Address } from "viem";
import { sharedFundAbi, tokenAbi, type FundPolicy } from "@dfund/shared";
import { publicClient } from "./chain";

// Reads for the new `SharedFund` (docs/plan-1112/03-contract.md §7.7) and the state table of 05-app.md §5.4.

export { sharedFundAbi };
export {
  formatRemaining,
  SharedKind,
  sharedOpenStates,
  SharedState,
  stateView,
  type Tone,
} from "./sharedState";

const kinds = new Map<string, Promise<boolean>>();
/** 05-app.md §2.6: ask `sharedFundVersion()` first; anything that does not answer 1 is an old fund. */
export function isSharedFund(address: string): Promise<boolean> {
  const key = address.toLowerCase();
  let known = kinds.get(key);
  if (!known) {
    known = publicClient
      .readContract({
        address: getAddress(address),
        abi: sharedFundAbi,
        functionName: "sharedFundVersion",
      })
      .then((version) => version === 1n)
      .catch(() => false);
    kinds.set(key, known);
  }
  return known;
}

export async function readSharedFund(address: Address, viewer: Address) {
  const read = <T>(functionName: string, args: readonly unknown[] = []) =>
    publicClient.readContract({
      address,
      abi: sharedFundAbi,
      functionName: functionName as never,
      args: args as never,
    }) as Promise<T>;
  const [
    name,
    members,
    threshold,
    votingDuration,
    token,
    proposalCount,
    rawPolicy,
    closed,
    memberCapital,
    commonPool,
    totalContributed,
    totalDonated,
    isMember,
  ] = await Promise.all([
    read<string>("name"),
    read<readonly Address[]>("members"),
    read<bigint>("threshold"),
    read<bigint>("votingDuration"),
    read<Address>("token"),
    read<bigint>("proposalCount"),
    read<readonly [number, number, number, number]>("policy"),
    read<boolean>("closed"),
    read<bigint>("memberCapital"),
    read<bigint>("commonPool"),
    read<bigint>("totalContributed"),
    read<bigint>("totalDonated"),
    read<boolean>("isMember", [viewer]),
  ]);
  const [balance, contributed, exitPreview, claimPreview] = await Promise.all([
    publicClient.readContract({
      address: token,
      abi: tokenAbi,
      functionName: "balanceOf",
      args: [address],
    }),
    Promise.all(members.map((member) => read<bigint>("contributedBy", [member]))),
    isMember && !closed ? read<bigint>("previewExit", [viewer]) : Promise.resolve(0n),
    isMember && closed ? read<bigint>("previewClaim", [viewer]) : Promise.resolve(0n),
  ]);
  const policy: FundPolicy = {
    largeSpendBps: Number(rawPolicy[0]),
    largeThreshold: Number(rawPolicy[1]),
    timelock: Number(rawPolicy[2]),
    vetoThreshold: Number(rawPolicy[3]),
  };
  return {
    name,
    members,
    threshold,
    votingDuration,
    token,
    proposalCount,
    policy,
    closed,
    memberCapital,
    commonPool,
    totalContributed,
    totalDonated,
    balance,
    isMember,
    contributedBy: new Map(
      members.map((member, i) => [member.toLowerCase(), contributed[i] ?? 0n]),
    ),
    exitPreview,
    claimPreview,
  };
}
export type SharedFundInfo = Awaited<ReturnType<typeof readSharedFund>>;

export async function readSharedProposal(
  address: Address,
  id: bigint,
  blockTag?: "pending" | "latest",
) {
  const options = blockTag ? { blockTag } : {};
  const [proposal, state, required] = await Promise.all([
    publicClient.readContract({
      address,
      abi: sharedFundAbi,
      functionName: "getProposal",
      args: [id],
      ...options,
    }),
    publicClient.readContract({
      address,
      abi: sharedFundAbi,
      functionName: "state",
      args: [id],
      ...options,
    }),
    publicClient.readContract({
      address,
      abi: sharedFundAbi,
      functionName: "requiredApprovals",
      args: [id],
      ...options,
    }),
  ]);
  return { proposal, state: Number(state), required: Number(required) };
}
export type SharedProposalInfo = Awaited<ReturnType<typeof readSharedProposal>>;

export async function sharedProposalList(address: Address, count: bigint, limit = 30) {
  const first = count > BigInt(limit) ? count - BigInt(limit) : 0n;
  const ids: bigint[] = [];
  for (let id = count - 1n; id >= first; id--) ids.push(id);
  const rows: { id: bigint; value: SharedProposalInfo }[] = [];
  for (let start = 0; start < ids.length; start += 10)
    rows.push(
      ...(await Promise.all(
        ids
          .slice(start, start + 10)
          .map(async (id) => ({ id, value: await readSharedProposal(address, id) })),
      )),
    );
  return rows;
}

/** Addresses packed in a `ReplaceMember` value. */
export const addressInValue = (value: bigint): Address =>
  getAddress(`0x${value.toString(16).padStart(40, "0")}`);
