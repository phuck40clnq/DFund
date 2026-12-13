import { api } from "./api";
import { topUpTestGas } from "./testGas";
import {
  BaseError,
  ContractFunctionRevertedError,
  UserRejectedRequestError,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeFunctionData,
  getAddress,
  http,
  isAddress,
  custom,
  type Abi,
  type Address,
  type Hex,
} from "viem";
import { baseSepolia, foundry } from "viem/chains";
import type { PrivateKeyAccount } from "viem/accounts";
import {
  contractErrorAbi,
  factoryAbi,
  formatToken,
  fundAbi,
  type FundPolicy,
  parseTokenAmount,
  proposalKindLabels,
  proposalStateLabels,
  tokenAbi,
  voteTypedData,
  treasuryAbi,
} from "@dfund/shared";

export { factoryAbi, fundAbi, tokenAbi, shortAddress } from "@dfund/shared";

export const localDemo = import.meta.env.VITE_DEMO_LOCAL === "1";
export const chain = localDemo ? foundry : baseSepolia;
export const explorer = localDemo ? null : "https://sepolia.basescan.org";
// Resolve same-origin RPC paths before viem constructs its Request objects.
const rpcUrl = new URL(
  import.meta.env.VITE_RPC_URL ??
    (localDemo ? "http://127.0.0.1:8545" : "https://sepolia.base.org"),
  window.location.origin,
).href;
export const publicClient = createPublicClient({
  chain,
  transport: http(rpcUrl),
  // Anvil mines instantly; the 4 s default receipt polling would make every demo click feel slow.
  pollingInterval: localDemo ? 300 : 2_000,
});

const errorMessages: Record<string, string> = {
  NoWithdrawalRights: "Contributions to organization funds are donations, not withdrawable shares.",
  InvalidConfig: "Invalid fund settings.",
  NotMember: "You are not a member of this fund.",
  // SharedFund (docs/plan-1112/03-contract.md §9).
  CreatorNotMember: "You must be one of the members of the fund you create.",
  InvalidName: "The fund name must be 1 to 80 bytes.",
  InvalidMembers: "Invalid member list (2 to 20 people, no duplicates).",
  InvalidPeriod: "The voting period must be between 1 hour and 30 days.",
  Closed: "The fund has been dissolved. You can only claim your share.",
  NotClosed: 'The fund is not dissolved. Use "Leave fund" instead.',
  ZeroShares: "This contribution is too small.",
  CannotLeave: "You are the last member. Propose to dissolve the fund to get your money back.",
  InvalidAccount: "Invalid wallet address.",
  InvalidPayload: "Invalid proposal data.",
  ThresholdUnchanged: "The new threshold must differ from the current one.",
  PolicyUnchanged: "The new policy must differ from the current one.",
  NotVetoable: "A veto is only possible during the waiting period.",
  AlreadyVetoed: "You have already vetoed this proposal.",
  NotCancellable: "This proposal has ended and can no longer be cancelled.",
  NotExecutable: "The waiting period has not ended yet, or the execution window has passed.",
  InsufficientBalance:
    "The fund does not have enough money for this payment yet. Try again when it has more.",
  CommonPoolNotEmpty: "Spend all donations before dissolving the fund.",
  InvalidAmount: "Enter an amount greater than zero.",
  InvalidRecipient: "Enter a valid recipient address other than the fund itself.",
  InvalidDescription: "The description must be between 1 and 280 UTF-8 bytes.",
  UnknownProposal: "Proposal not found.",
  NotActive: "Voting has closed for this proposal.",
  NotApproved: "This proposal is not approved or is no longer valid.",
  NotApprover: "Only an approver who voted to approve can execute this proposal.",
  AlreadyVoted: "You have already voted on this proposal.",
  InsufficientFundBalance: "The fund does not have enough tokens for this payment.",
  InvalidMemberChange: "Invalid approver change. Check the address and the 20-approver limit.",
  InvalidThreshold:
    "Approvals must be a strict majority of the current approvers and differ from the current setting.",
  InvalidPolicy:
    "Invalid or unchanged approval policy. Check amounts, approvals, waiting period and veto settings.",
  TimelockDisabled: "This fund has no waiting period. Execute the approved proposal directly.",
  TimelockActive: "The waiting period has not ended yet.",
  MustQueueFirst: "Queue this proposal first, then execute it after the waiting period.",
  NotQueued: "Only a queued proposal can be vetoed.",
  VetoDisabled: "Vetoes are disabled for this fund.",
  VetoWindowClosed: "The veto window has closed.",
  NotProposer: "Only the proposer can cancel this proposal.",
  InvalidSignature: "Invalid vote signature. Please sign again.",
  InvalidEvidence: "Invalid attachment hash or label. Labels must not exceed 80 UTF-8 bytes.",
  MintAmountExceedsCap: "This amount exceeds the test-token limit per request.",
  ERC20InsufficientBalance: "Your wallet does not have enough tokens.",
  ERC20InsufficientAllowance: "Approve the fund to use enough tokens first.",
};

function explainRevert(cause: unknown): string {
  if (cause instanceof BaseError) {
    const revert = cause.walk((error) => error instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName;
      if (name && errorMessages[name]) return errorMessages[name];
      if (name && name !== "Error" && name !== "Panic") return `Contract error: ${name}`;
      if (revert.reason) return `Transaction rejected: ${revert.reason}`;
    }
    return cause.shortMessage;
  }
  return cause instanceof Error ? cause.message : "The blockchain transaction failed";
}

export type EvmWallet = {
  address: string;
  chainId: string;
  switchChain: (id: number) => Promise<void>;
  getEthereumProvider: () => Promise<unknown>;
  sign: (message: string) => Promise<string>;
  localAccount?: PrivateKeyAccount;
  getAccount?: () => Promise<PrivateKeyAccount>;
};

export const money = formatToken;
export const amount = parseTokenAmount;
export function validAddress(value: string): value is Address {
  return isAddress(value);
}

/** Where a transaction is, so the UI can show the spec's sign → sent → confirming → done steps. */
export type TxStage =
  | { step: "checking" }
  | { step: "funding" }
  | { step: "signing" }
  | { step: "confirming"; hash: Hex }
  | { step: "done"; hash: Hex }
  | { step: "failed"; message: string; hash?: Hex };

export async function send(
  wallet: EvmWallet,
  to: Address,
  abi: Abi,
  functionName: string,
  args: readonly unknown[],
  onStage?: (stage: TxStage) => void,
  // SharedFund `execute` must be simulated at "pending": on Anvil, "latest" keeps the last block's time
  // while the waiting period has ended by the clock (05-app.md SC-08).
  options: { blockTag?: "pending" } = {},
) {
  if (localDemo) await api("/wallet/local-gas", { method: "POST" });
  const account = wallet.localAccount ?? getAddress(wallet.address);
  onStage?.({ step: "checking" });
  try {
    await publicClient.simulateContract({
      address: to,
      abi: [...abi, ...contractErrorAbi],
      functionName,
      args,
      account,
      ...(options.blockTag ? { blockTag: options.blockTag } : {}),
    });
  } catch (cause) {
    const message = explainRevert(cause);
    onStage?.({ step: "failed", message });
    throw new Error(message, { cause });
  }
  if (!localDemo) {
    const from = getAddress(wallet.address);
    await topUpTestGas({
      balance: () => publicClient.getBalance({ address: from }),
      fee: async () => {
        const [gas, fees] = await Promise.all([
          publicClient.estimateContractGas({ address: to, abi, functionName, args, account: from }),
          publicClient.estimateFeesPerGas(),
        ]);
        return gas * fees.maxFeePerGas;
      },
      drip: () => api("/wallet/test-gas", { method: "POST" }),
      onDrip: () => onStage?.({ step: "funding" }),
    });
  }
  const data = encodeFunctionData({ abi, functionName, args });
  let hash: Hex;
  try {
    const localAccount = wallet.localAccount ?? (await wallet.getAccount?.());
    onStage?.({ step: "signing" });
    if (localAccount) {
      const client = createWalletClient({
        account: localAccount,
        chain,
        transport: http(rpcUrl),
      });
      hash = await client.sendTransaction({ to, data });
    } else {
      if (wallet.chainId !== `eip155:${chain.id}`) await wallet.switchChain(chain.id);
      const provider = await wallet.getEthereumProvider();
      const client = createWalletClient({
        account: getAddress(wallet.address),
        chain,
        transport: custom(provider as Parameters<typeof custom>[0]),
      });
      hash = await client.sendTransaction({ to, data });
    }
  } catch (cause) {
    const rejected =
      cause instanceof BaseError &&
      cause.walk((error) => error instanceof UserRejectedRequestError);
    const message = rejected
      ? "You declined the signature. No transaction was sent."
      : explainRevert(cause);
    onStage?.({ step: "failed", message });
    throw new Error(message, { cause });
  }
  onStage?.({ step: "confirming", hash });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    const message = "The transaction was reverted on the blockchain";
    onStage?.({ step: "failed", message, hash });
    throw new Error(message);
  }
  onStage?.({ step: "done", hash });
  return { hash, receipt };
}

/** Signs a vote off-chain (EIP-712), so a relayer can submit it and pay the gas. */
export async function signVote(wallet: EvmWallet, fund: Address, id: bigint, approve: boolean) {
  const voter = getAddress(wallet.address);
  const typed = voteTypedData(fund, chain.id, id, approve, voter);
  const localAccount = wallet.localAccount ?? (await wallet.getAccount?.());
  if (localAccount) return localAccount.signTypedData(typed);
  if (wallet.chainId !== `eip155:${chain.id}`) await wallet.switchChain(chain.id);
  const provider = await wallet.getEthereumProvider();
  const client = createWalletClient({
    account: voter,
    chain,
    transport: custom(provider as Parameters<typeof custom>[0]),
  });
  return client.signTypedData(typed);
}

export function createdFund(
  logs: readonly { address: Address; data: Hex; topics: readonly Hex[] }[],
  factory: Address,
): Address | null {
  for (const log of logs) {
    if (log.address.toLowerCase() !== factory.toLowerCase() || log.topics.length === 0) continue;
    try {
      const decoded = decodeEventLog({
        abi: factoryAbi,
        data: log.data,
        topics: [...log.topics] as [Hex, ...Hex[]],
      });
      if (decoded.eventName === "FundCreated") return decoded.args.fund;
    } catch {
      /* unrelated event */
    }
  }
  return null;
}

export async function readFund(address: Address) {
  const [name, members, threshold, votingDuration, token, proposalCount] = await Promise.all([
    publicClient.readContract({ address, abi: fundAbi, functionName: "name" }),
    publicClient.readContract({ address, abi: fundAbi, functionName: "members" }),
    publicClient.readContract({ address, abi: fundAbi, functionName: "threshold" }),
    publicClient.readContract({ address, abi: fundAbi, functionName: "votingDuration" }),
    publicClient.readContract({ address, abi: fundAbi, functionName: "token" }),
    publicClient.readContract({ address, abi: fundAbi, functionName: "proposalCount" }),
  ]);
  const balance = await publicClient.readContract({
    address: token,
    abi: tokenAbi,
    functionName: "balanceOf",
    args: [address],
  });
  const [epoch, rawPolicy] = await Promise.all([
    publicClient.readContract({ address, abi: fundAbi, functionName: "epoch" }),
    publicClient.readContract({ address, abi: fundAbi, functionName: "policy" }),
  ]);
  const treasury =
    (await publicClient
      .readContract({ address, abi: treasuryAbi, functionName: "treasuryVersion" })
      .catch(() => 0n)) === 2n;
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
    balance,
    epoch,
    policy,
    treasury,
  };
}

export async function readProposal(address: Address, id: bigint) {
  const [proposal, state, required] = await Promise.all([
    publicClient.readContract({ address, abi: fundAbi, functionName: "getProposal", args: [id] }),
    publicClient.readContract({ address, abi: fundAbi, functionName: "state", args: [id] }),
    publicClient.readContract({
      address,
      abi: fundAbi,
      functionName: "requiredApprovals",
      args: [id],
    }),
  ]);
  return { proposal, state: Number(state), required: Number(required) };
}

export const stateLabels = proposalStateLabels;
export const kindLabels = proposalKindLabels;

/** Matches `CommunityFund.Kind`. */
export const Kind = {
  Spend: 0,
  AddMember: 1,
  RemoveMember: 2,
  SetThreshold: 3,
  SetPolicy: 4,
  ReplaceMember: 5,
} as const;

/** Reads the wallet address a `ReplaceMember` proposal stores in its `amount` field. */
export const addressOfValue = (value: bigint): Address =>
  getAddress(`0x${value.toString(16).padStart(40, "0")}`);

/** Reads each member's running contribution total straight from the contract. */
export async function readContributions(address: Address, members: readonly Address[]) {
  const values = await Promise.all(
    members.map((member) =>
      publicClient.readContract({
        address,
        abi: fundAbi,
        functionName: "contributions",
        args: [member],
      }),
    ),
  );
  return new Map(members.map((member, index) => [member.toLowerCase(), values[index] ?? 0n]));
}

/** 0 = chưa bỏ phiếu, 1 = đồng ý, 2 = từ chối, matching `CommunityFund.votes`. */
export async function readVotes(address: Address, id: bigint, members: readonly Address[]) {
  const values = await Promise.all(
    members.map((member) =>
      publicClient.readContract({
        address,
        abi: fundAbi,
        functionName: "votes",
        args: [id, member],
      }),
    ),
  );
  return members.map((member, index) => ({ member, vote: Number(values[index] ?? 0) }));
}

/** What `member` would get back if they left or were removed right now. */
export function readShare(address: Address, member: Address) {
  return publicClient.readContract({
    address,
    abi: fundAbi,
    functionName: "shareOf",
    args: [member],
  });
}
