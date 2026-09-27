import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeFunctionData,
  formatUnits,
  getAddress,
  http,
  isAddress,
  parseAbi,
  parseUnits,
  custom,
  type Abi,
  type Address,
  type Hex,
} from "viem";
import { baseSepolia } from "viem/chains";
import { foundry } from "viem/chains";
import { mnemonicToAccount } from "viem/accounts";

export const localDemo = import.meta.env.VITE_DEMO_LOCAL === "1";
export const chain = localDemo ? foundry : baseSepolia;
export const explorer = localDemo ? null : "https://sepolia.basescan.org";
export const publicClient = createPublicClient({
  chain,
  transport: http(
    import.meta.env.VITE_RPC_URL ??
      (localDemo ? "http://127.0.0.1:8545" : "https://sepolia.base.org"),
  ),
});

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

export const factoryAbi = parseAbi([
  "function token() view returns (address)",
  "function createFund(string name,address[] members,uint256 threshold,uint256 votingDuration) returns (address)",
  "event FundCreated(address indexed fund,address indexed creator,string name)",
]);
export const tokenAbi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function mint(address,uint256)",
]);
export const fundAbi = parseAbi([
  "function name() view returns (string)",
  "function token() view returns (address)",
  "function members() view returns (address[])",
  "function threshold() view returns (uint256)",
  "function votingDuration() view returns (uint256)",
  "function contributions(address) view returns (uint256)",
  "function proposalCount() view returns (uint256)",
  "function getProposal(uint256) view returns ((address proposer,address recipient,uint256 amount,uint64 deadline,uint32 approvals,uint32 rejections,bool executed,string description))",
  "function state(uint256) view returns (uint8)",
  "function votes(uint256,address) view returns (uint8)",
  "function contribute(uint256)",
  "function createProposal(address,uint256,string) returns (uint256)",
  "function vote(uint256,bool)",
  "function execute(uint256)",
  "event Contribution(address indexed member,uint256 amount)",
  "event ProposalCreated(uint256 indexed id,address indexed proposer,address indexed recipient,uint256 amount,uint64 deadline,string description)",
  "event VoteCast(uint256 indexed id,address indexed member,bool approve)",
  "event ProposalExecuted(uint256 indexed id,address indexed executor,address indexed recipient,uint256 amount)",
]);

// Custom errors that can revert a call through fundAbi/tokenAbi, gathered here so
// simulateContract can decode them by name regardless of which contract in the call
// chain (e.g. contribute() calling into TestUSD) actually threw.
const knownErrors = parseAbi([
  "error InvalidConfig()",
  "error NotMember()",
  "error InvalidAmount()",
  "error InvalidRecipient()",
  "error InvalidDescription()",
  "error UnknownProposal()",
  "error NotActive()",
  "error NotApproved()",
  "error NotApprover()",
  "error AlreadyVoted()",
  "error InsufficientFundBalance()",
  "error TooManyProposals()",
  "error MintAmountExceedsCap(uint256 requested, uint256 cap)",
  "error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)",
  "error ERC20InvalidSender(address sender)",
  "error ERC20InvalidReceiver(address receiver)",
  "error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed)",
  "error ERC20InvalidApprover(address approver)",
  "error ERC20InvalidSpender(address spender)",
]);

const errorMessages: Record<string, string> = {
  InvalidConfig: "Cấu hình quỹ không hợp lệ.",
  NotMember: "Bạn không phải thành viên của quỹ này.",
  InvalidAmount: "Số tiền phải lớn hơn 0.",
  InvalidRecipient: "Địa chỉ người nhận không hợp lệ (không thể là chính địa chỉ quỹ).",
  InvalidDescription: "Mô tả phải dài 1–280 byte.",
  UnknownProposal: "Không tìm thấy đề xuất này.",
  NotActive: "Đề xuất không còn ở trạng thái đang bỏ phiếu.",
  NotApproved: "Đề xuất chưa đủ phiếu duyệt, hoặc đã bị bác/hết hạn.",
  NotApprover: "Chỉ thành viên đã bỏ phiếu đồng ý mới có thể thực thi đề xuất này.",
  AlreadyVoted: "Bạn đã bỏ phiếu cho đề xuất này rồi.",
  InsufficientFundBalance: "Quỹ chưa đủ số dư để chi khoản này.",
  TooManyProposals: "Quỹ đã đạt giới hạn số đề xuất tối đa.",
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

export function shortAddress(value: string) {
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}
export function money(value: bigint) {
  return `${formatUnits(value, 6)} tUSD`;
}
export function amount(value: string) {
  return parseUnits(value, 6);
}
export function validAddress(value: string): value is Address {
  return isAddress(value);
}

export async function send(
  wallet: EvmWallet,
  to: Address,
  abi: Abi,
  functionName: string,
  args: readonly unknown[],
) {
  const account = wallet.localAccount ?? getAddress(wallet.address);
  try {
    await publicClient.simulateContract({
      address: to,
      abi: [...abi, ...knownErrors],
      functionName,
      args,
      account,
    });
  } catch (cause) {
    throw new Error(explainRevert(cause), { cause });
  }
  if (wallet.localAccount) {
    const client = createWalletClient({
      account: wallet.localAccount,
      chain,
      transport: http(import.meta.env.VITE_RPC_URL ?? "http://127.0.0.1:8545"),
    });
    const data = encodeFunctionData({ abi, functionName, args });
    const hash = await client.sendTransaction({ to, data });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error("Giao dịch thất bại trên blockchain cục bộ");
    return { hash, receipt };
  }
  if (wallet.chainId !== `eip155:${chain.id}`) await wallet.switchChain(chain.id);
  const provider = await wallet.getEthereumProvider();
  const client = createWalletClient({
    account: getAddress(wallet.address),
    chain,
    transport: custom(provider as Parameters<typeof custom>[0]),
  });
  const data = encodeFunctionData({ abi, functionName, args });
  const hash = await client.sendTransaction({ to, data });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("Giao dịch thất bại trên blockchain");
  return { hash, receipt };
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
  return { name, members, threshold, votingDuration, token, proposalCount, balance };
}

export async function readProposal(address: Address, id: bigint) {
  const [proposal, state] = await Promise.all([
    publicClient.readContract({ address, abi: fundAbi, functionName: "getProposal", args: [id] }),
    publicClient.readContract({ address, abi: fundAbi, functionName: "state", args: [id] }),
  ]);
  return { proposal, state: Number(state) };
}

export const stateLabels = ["Đang bỏ phiếu", "Đã duyệt, chờ chi", "Bị bác", "Hết hạn", "Đã chi"];
