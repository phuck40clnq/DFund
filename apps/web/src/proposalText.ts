import { Kind, money } from "./chain";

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
    default:
      return `${money(proposal.amount)} → ${nameOf(proposal.recipient)}`;
  }
}

/** Governance proposals change the rules, so they invalidate every other open proposal. */
export const changesRules = (kind: number) => kind !== Kind.Spend;

export const statePills = ["amber", "green", "red", "gray", "green", "gray"];
