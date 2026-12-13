import { counted, describePolicy, formatDuration, unpackPolicy } from "@dfund/shared";
import { Kind, money } from "./chain";

type ProposalFields = { kind: number; recipient: string; amount: bigint };

/** One line that says what a proposal does, whatever its kind. */
export function proposalSummary(proposal: ProposalFields, nameOf: (address: string) => string) {
  switch (proposal.kind) {
    case Kind.AddMember:
      return `Add ${nameOf(proposal.recipient)} as an approver`;
    case Kind.RemoveMember:
      return `Remove ${nameOf(proposal.recipient)} as an approver`;
    case Kind.SetThreshold:
      return `Set required approvals to ${counted(proposal.amount, "vote")}`;
    case Kind.SetPolicy:
      return `Update the approval policy: ${policyHeadline(proposal.amount)}`;
    case Kind.ReplaceMember:
      return `Replace the wallet for ${nameOf(proposal.recipient)}`;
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
      ? `payments over ${policy.largeSpendBps / 100}% of the balance require ${counted(policy.largeThreshold, "vote")}`
      : "one approval threshold for all payments",
    policy.timelock ? `wait ${formatDuration(policy.timelock)}` : "no waiting period",
    policy.vetoThreshold ? counted(policy.vetoThreshold, "veto", "vetoes") : "vetoes disabled",
  ];
  return parts.join(" · ");
}

/** Full sentences for the confirm dialog and the proposal page. */
export const policySentences = (packed: bigint, members: number, threshold: number) =>
  describePolicy(unpackPolicy(packed), members, threshold);
