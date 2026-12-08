import { parseAbi, type Address } from "viem";

export const factoryAbi = parseAbi([
  "function token() view returns (address)",
  "function createFund(string name,address[] members,uint256 threshold,uint256 votingDuration,(uint32 largeSpendBps,uint32 largeThreshold,uint32 timelock,uint32 vetoThreshold) policy) returns (address)",
  "event FundCreated(address indexed fund,address indexed creator,string name)",
]);

export const tokenAbi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function mint(address,uint256)",
]);

export const fundEventAbi = parseAbi([
  "event Contribution(address indexed member,uint256 amount)",
  "event ProposalCreated(uint256 indexed id,address indexed proposer,address indexed recipient,uint256 amount,uint64 deadline,uint8 kind,string description)",
  "event VoteCast(uint256 indexed id,address indexed member,bool approve)",
  "event ProposalExecuted(uint256 indexed id,address indexed executor,address indexed recipient,uint256 amount)",
  "event MemberAdded(address indexed member)",
  "event MemberRemoved(address indexed member,uint256 refund,bool voluntary)",
  "event ThresholdChanged(uint256 threshold)",
  "event ProposalQueued(uint256 indexed id,address indexed member,uint256 required,uint64 executableAt)",
  "event VetoCast(uint256 indexed id,address indexed member,uint256 vetoes)",
  "event ProposalCancelled(uint256 indexed id,address indexed proposer)",
  "event PolicyChanged(uint32 largeSpendBps,uint32 largeThreshold,uint32 timelock,uint32 vetoThreshold)",
  "event MemberReplaced(address indexed oldMember,address indexed newMember)",
  "event EvidenceAttached(uint256 indexed id,address indexed member,bytes32 digest,string label)",
]);

export const fundAbi = [
  ...parseAbi([
    "function name() view returns (string)",
    "function token() view returns (address)",
    "function members() view returns (address[])",
    "function threshold() view returns (uint256)",
    "function epoch() view returns (uint32)",
    "function totalContributions() view returns (uint256)",
    "function isMember(address) view returns (bool)",
    "function shareOf(address) view returns (uint256)",
    "function votingDuration() view returns (uint256)",
    "function policy() view returns (uint32 largeSpendBps,uint32 largeThreshold,uint32 timelock,uint32 vetoThreshold)",
    "function requiredApprovals(uint256) view returns (uint256)",
    "function vetoed(uint256,address) view returns (bool)",
    "function contributions(address) view returns (uint256)",
    "function proposalCount() view returns (uint256)",
    "function getProposal(uint256) view returns ((address proposer,address recipient,uint256 amount,uint64 deadline,uint32 approvals,uint32 rejections,bool executed,uint8 kind,uint32 epoch,uint64 executableAt,uint32 vetoes,bool cancelled,string description))",
    "function state(uint256) view returns (uint8)",
    "function votes(uint256,address) view returns (uint8)",
    "function contribute(uint256)",
    "function createProposal(uint8 kind,address target,uint256 value,string description) returns (uint256)",
    "function vote(uint256,bool)",
    "function voteBySig(uint256 id,bool approve,address voter,bytes signature)",
    "function attachEvidence(uint256 id,bytes32 digest,string label)",
    "function queue(uint256)",
    "function veto(uint256)",
    "function cancel(uint256)",
    "function execute(uint256)",
    "function leave()",
  ]),
  ...fundEventAbi,
] as const;

// Custom errors that can revert a call through fundAbi/tokenAbi, gathered here so a
// simulation can decode them by name regardless of which contract in the call chain
// (e.g. contribute() calling into TestUSD) actually threw.
export const contractErrorAbi = parseAbi([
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
  "error InvalidMemberChange()",
  "error InvalidThreshold()",
  "error InvalidPolicy()",
  "error TimelockDisabled()",
  "error TimelockActive()",
  "error MustQueueFirst()",
  "error NotQueued()",
  "error VetoDisabled()",
  "error VetoWindowClosed()",
  "error NotProposer()",
  "error InvalidSignature()",
  "error InvalidEvidence()",
  // SharedFund and SharedFundFactory (docs/plan-1112/03-contract.md §9)
  "error AlreadyVetoed()",
  "error CannotLeave()",
  "error Closed()",
  "error CreatorNotMember()",
  "error IndexOutOfRange()",
  "error InsufficientBalance()",
  "error InvalidAccount()",
  "error InvalidMembers()",
  "error InvalidName()",
  "error InvalidPayload()",
  "error InvalidPeriod()",
  "error NotCancellable()",
  "error NotClosed()",
  "error NotExecutable()",
  "error NotVetoable()",
  "error PolicyUnchanged()",
  "error ReentrancyGuardReentrantCall()",
  "error SafeERC20FailedOperation(address token)",
  "error ThresholdUnchanged()",
  "error ZeroShares()",
  "error MintAmountExceedsCap(uint256 requested, uint256 cap)",
  "error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)",
  "error ERC20InvalidSender(address sender)",
  "error ERC20InvalidReceiver(address receiver)",
  "error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed)",
  "error ERC20InvalidApprover(address approver)",
  "error ERC20InvalidSpender(address spender)",
]);

/** EIP-712 description of a signed vote; matches `CommunityFund.VOTE_TYPEHASH` and the contract's domain. */
export const voteTypes = {
  Vote: [
    { name: "id", type: "uint256" },
    { name: "approve", type: "bool" },
    { name: "voter", type: "address" },
  ],
} as const;

export function voteTypedData(
  fund: Address,
  chainId: number,
  id: bigint,
  approve: boolean,
  voter: Address,
) {
  return {
    domain: { name: "DFund Community Fund", version: "1", chainId, verifyingContract: fund },
    types: voteTypes,
    primaryType: "Vote" as const,
    message: { id, approve, voter },
  };
}
