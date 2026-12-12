import { money } from "./chain";
import { policyHeadline } from "./proposalText";
import { addressInValue, SharedKind } from "./sharedChain";

type ProposalFields = { kind: number; recipient: string; amount: bigint };

/** One line for a SharedFund proposal, whatever its kind. */
export function sharedProposalSummary(
  proposal: ProposalFields,
  nameOf: (address: string) => string,
) {
  switch (proposal.kind) {
    case SharedKind.AddMember:
      return `Add ${nameOf(proposal.recipient)} as a member`;
    case SharedKind.RemoveMember:
      return `Remove ${nameOf(proposal.recipient)} from the fund`;
    case SharedKind.SetThreshold:
      return `Set required approvals to ${proposal.amount.toString()}`;
    case SharedKind.SetPolicy:
      return `Change the rules: ${policyHeadline(proposal.amount)}`;
    case SharedKind.ReplaceMember:
      return `Replace ${nameOf(proposal.recipient)}'s wallet with ${nameOf(addressInValue(proposal.amount))}`;
    case SharedKind.Dissolve:
      return `Dissolve the fund; donations go to ${nameOf(proposal.recipient)}`;
    default:
      return `${money(proposal.amount)} → ${nameOf(proposal.recipient)}`;
  }
}
