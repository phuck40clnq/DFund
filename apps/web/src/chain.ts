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
import { mnemonicToAccount } from "viem/accounts";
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
} from "@dfund/shared";

export { factoryAbi, fundAbi, tokenAbi, shortAddress } from "@dfund/shared";

export const localDemo = import.meta.env.VITE_DEMO_LOCAL === "1";
export const chain = localDemo ? foundry : baseSepolia;
export const explorer = localDemo ? null : "https://sepolia.basescan.org";
export const publicClient = createPublicClient({
  chain,
  transport: http(
    import.meta.env.VITE_RPC_URL ??
      (localDemo ? "http://127.0.0.1:8545" : "https://sepolia.base.org"),
  ),
  // Anvil mines instantly; the 4 s default receipt polling would make every demo click feel slow.
  pollingInterval: localDemo ? 300 : 2_000,
});

/**
 * Demo only: moves Anvil's clock past `deadline` and mines a block, so an expired proposal can be
 * shown in class without waiting days. Public networks reject these RPC methods.
 */
export async function skipPastDeadline(deadline: bigint) {
  if (!localDemo) throw new Error("Chỉ dùng được trên Anvil cục bộ");
  const block = await publicClient.getBlock({ blockTag: "latest" });
  await skipSeconds(Number(deadline - block.timestamp) + 1);
}

/** Demo only: moves Anvil's clock forward by `seconds` (if positive) and mines a block. */
export async function skipSeconds(seconds: number) {
  if (!localDemo) throw new Error("Chỉ dùng được trên Anvil cục bộ");
  const rpc = publicClient.request as (args: {
    method: string;
    params: unknown[];
  }) => Promise<unknown>;
  if (seconds > 0) await rpc({ method: "evm_increaseTime", params: [seconds] });
  await rpc({ method: "evm_mine", params: [] });
}

const demoMnemonic = "test test test test test test test test test test test junk";
export const demoNames = ["An · Người tạo quỹ", "Bình · Thành viên", "Chi · Thành viên"];
export function createDemoWallet(index: number): EvmWallet {
  const account = mnemonicToAccount(demoMnemonic, { addressIndex: index });
  return {
    address: account.address,
    chainId: `eip155:${foundry.id}`,
    switchChain: async () => {},
    getEthereumProvider: async () => {
      throw new Error("Ví demo chỉ dùng trên Anvil cục bộ");
    },
    sign: (message) => account.signMessage({ message }),
    localAccount: account,
  };
}

const errorMessages: Record<string, string> = {
  InvalidConfig: "Cấu hình quỹ không hợp lệ.",
  NotMember: "Bạn không phải thành viên của quỹ này.",
  InvalidAmount: "Số tiền phải lớn hơn 0.",
  InvalidRecipient: "Địa chỉ người nhận không hợp lệ (không thể là chính địa chỉ quỹ).",
  InvalidDescription: "Mô tả phải dài 1–280 byte.",
  UnknownProposal: "Không tìm thấy đề xuất này.",
  NotActive:
    "Đề xuất không còn ở trạng thái đang bỏ phiếu (đã đủ phiếu, hết hạn hoặc bị thay thế).",
  NotApproved: "Đề xuất chưa đủ phiếu duyệt, hoặc đã bị bác, hết hạn hay bị thay thế.",
  NotApprover: "Chỉ thành viên đã bỏ phiếu đồng ý mới có thể thực thi đề xuất này.",
  AlreadyVoted: "Bạn đã bỏ phiếu cho đề xuất này rồi.",
  InsufficientFundBalance: "Quỹ chưa đủ số dư để chi khoản này.",
  InvalidMemberChange:
    "Thay đổi thành viên không hợp lệ (đã là thành viên, không phải thành viên, hoặc quỹ sẽ không còn ai / vượt 20 người).",
  InvalidThreshold:
    "Ngưỡng duyệt phải là đa số của số thành viên hiện tại và khác ngưỡng đang dùng.",
  InvalidPolicy:
    "Chính sách duyệt chi không hợp lệ hoặc trùng với chính sách đang dùng (kiểm tra tỷ lệ, số phiếu, thời gian chờ và phủ quyết).",
  TimelockDisabled: "Quỹ này không có thời gian chờ nên không cần xếp hàng; thực thi thẳng.",
  TimelockActive: "Chưa hết thời gian chờ. Hãy quay lại sau khi đồng hồ đếm ngược kết thúc.",
  MustQueueFirst: "Quỹ có thời gian chờ: cần bấm xếp hàng trước, rồi thực thi sau khi hết giờ chờ.",
  NotQueued: "Đề xuất không ở trong hàng chờ nên không thể phủ quyết.",
  VetoDisabled: "Quỹ này không bật quyền phủ quyết.",
  VetoWindowClosed: "Đã hết thời gian chờ nên không thể phủ quyết nữa.",
  NotProposer: "Chỉ người tạo đề xuất mới hủy được đề xuất này.",
  InvalidSignature: "Chữ ký phiếu không hợp lệ. Hãy thử ký lại.",
  InvalidEvidence: "Chứng từ không hợp lệ (mã băm trống hoặc nhãn dài quá 80 byte).",
  MintAmountExceedsCap: "Số tiền mint vượt quá giới hạn mỗi lần.",
  ERC20InsufficientBalance: "Số dư token không đủ cho giao dịch này.",
  ERC20InsufficientAllowance: "Chưa cấp đủ quyền sử dụng token cho quỹ.",
};

function explainRevert(cause: unknown): string {
  if (cause instanceof BaseError) {
    const revert = cause.walk((error) => error instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName;
      if (name && errorMessages[name]) return errorMessages[name];
      if (name && name !== "Error" && name !== "Panic") return `Hợp đồng từ chối: ${name}`;
      if (revert.reason) return `Giao dịch bị từ chối: ${revert.reason}`;
    }
    return cause.shortMessage;
  }
  return cause instanceof Error ? cause.message : "Giao dịch thất bại trên blockchain";
}

export type EvmWallet = {
  address: string;
  chainId: string;
  switchChain: (id: number) => Promise<void>;
  getEthereumProvider: () => Promise<unknown>;
  sign: (message: string) => Promise<string>;
  localAccount?: ReturnType<typeof mnemonicToAccount>;
};

export const money = formatToken;
export const amount = parseTokenAmount;
export function validAddress(value: string): value is Address {
  return isAddress(value);
}

/** Where a transaction is, so the UI can show the spec's sign → sent → confirming → done steps. */
export type TxStage =
  | { step: "checking" }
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
) {
  const account = wallet.localAccount ?? getAddress(wallet.address);
  onStage?.({ step: "checking" });
  try {
    await publicClient.simulateContract({
      address: to,
      abi: [...abi, ...contractErrorAbi],
      functionName,
      args,
      account,
    });
  } catch (cause) {
    const message = explainRevert(cause);
    onStage?.({ step: "failed", message });
    throw new Error(message, { cause });
  }
  const data = encodeFunctionData({ abi, functionName, args });
  onStage?.({ step: "signing" });
  let hash: Hex;
  try {
    if (wallet.localAccount) {
      const client = createWalletClient({
        account: wallet.localAccount,
        chain,
        transport: http(import.meta.env.VITE_RPC_URL ?? "http://127.0.0.1:8545"),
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
      ? "Bạn đã từ chối ký giao dịch. Không có gì được gửi lên blockchain."
      : explainRevert(cause);
    onStage?.({ step: "failed", message });
    throw new Error(message, { cause });
  }
  onStage?.({ step: "confirming", hash });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    const message = "Giao dịch bị hoàn tác (revert) trên blockchain";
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
  if (wallet.localAccount) return wallet.localAccount.signTypedData(typed);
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
  const policy: FundPolicy = {
    largeSpendBps: Number(rawPolicy[0]),
    largeThreshold: Number(rawPolicy[1]),
    timelock: Number(rawPolicy[2]),
    vetoThreshold: Number(rawPolicy[3]),
  };
  return { name, members, threshold, votingDuration, token, proposalCount, balance, epoch, policy };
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
