import { ProposalState } from "@dfund/shared";
import { SharedState } from "./sharedState.ts";

/**
 * Whether a request's on-chain payment has executed, so its author may report the outcome.
 * `GET /requests/:id` says which contract numbering `state` uses (03-contract §4.1): SharedFund
 * has Executable = 4 and Executed = 5; the old fund has Executed = 4.
 */
export function proposalExecuted(fundKind: "shared" | "legacy", state: number | null): boolean {
  if (state === null) return false;
  return state === (fundKind === "shared" ? SharedState.Executed : ProposalState.Executed);
}
