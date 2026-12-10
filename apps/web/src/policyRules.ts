import {
  policyError,
  policyPreset,
  policyPresetLabels,
  sharedPolicyError,
  sharedPolicyPreset,
  sharedPolicyPresetLabels,
  type FundPolicy,
  type PolicyPresetId,
} from "@dfund/shared";

export const policyPresetIds: PolicyPresetId[] = ["simple", "balanced", "strict"];

/**
 * Suggested policies and the validity check for the fund a policy is written to. A SharedFund always waits at
 * least a minute, so its "Simple" waits 1 hour (03-contract.md §2.3); an old fund keeps its own rules.
 */
export function policyRules(shared: boolean): {
  preset: (id: PolicyPresetId, members: number) => FundPolicy;
  problem: (policy: FundPolicy) => string | null;
  labels: Record<PolicyPresetId, { title: string; hint: string }>;
} {
  return shared
    ? { preset: sharedPolicyPreset, problem: sharedPolicyError, labels: sharedPolicyPresetLabels }
    : { preset: policyPreset, problem: policyError, labels: policyPresetLabels };
}
