import { describePolicy, formatDuration, unpackPolicy } from "@dfund/shared";
import { Kind, addressOfValue, money, shortAddress } from "./chain";

type ProposalFields = { kind: number; recipient: string; amount: bigint };

/** One line that says what a proposal does, whatever its kind. */
export function proposalSummary(proposal: ProposalFields, nameOf: (address: string) => string) {
  switch (proposal.kind) {
    case Kind.AddMember:
      return `Thêm ${nameOf(proposal.recipient)} vào quỹ`;
    case Kind.RemoveMember:
      return `Loại ${nameOf(proposal.recipient)} khỏi quỹ và hoàn phần của họ`;
    case Kind.SetThreshold:
      return `Đổi ngưỡng duyệt thành ${proposal.amount.toString()} phiếu`;
    case Kind.SetPolicy:
      return `Đổi chính sách duyệt chi: ${policyHeadline(proposal.amount)}`;
    case Kind.ReplaceMember:
      return `Thay ví của ${nameOf(proposal.recipient)} bằng ${shortAddress(addressOfValue(proposal.amount))}`;
    default:
      return `${money(proposal.amount)} → ${nameOf(proposal.recipient)}`;
  }
}

/** Governance proposals change the rules, so they invalidate every other open proposal. */
export const changesRules = (kind: number) => kind !== Kind.Spend;

/** CSS colour of the state pill, indexed by `CommunityFund.State`. */
export const statePills = [
  "amber",
  "green",
  "red",
  "gray",
  "green",
  "gray",
  "amber",
  "gray",
  "red",
];

/** Short description of the policy packed in a `SetPolicy` proposal. */
export function policyHeadline(packed: bigint) {
  const policy = unpackPolicy(packed);
  const parts = [
    policy.largeSpendBps
      ? `chi trên ${policy.largeSpendBps / 100}% số dư cần ${policy.largeThreshold} phiếu`
      : "không phân tầng khoản chi",
    policy.timelock ? `chờ ${formatDuration(policy.timelock)}` : "không chờ",
    policy.vetoThreshold ? `${policy.vetoThreshold} phiếu phủ quyết` : "không phủ quyết",
  ];
  return parts.join(" · ");
}

/** Full sentences for the confirm dialog and the proposal page. */
export const policySentences = (packed: bigint, members: number, threshold: number) =>
  describePolicy(unpackPolicy(packed), members, threshold);
