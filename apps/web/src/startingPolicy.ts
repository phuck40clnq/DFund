import {
  sharedPolicyPreset,
  type FundPolicy,
  type FundTemplate,
  type PolicyPresetId,
} from "@dfund/shared";

/** The level a template starts on (O14, revised 9/12/2026): Friends "Simple", Club "Balanced". */
export function startingPreset(template: FundTemplate): PolicyPresetId {
  return template === "friends" ? "simple" : "balanced";
}

/**
 * Rules a new SharedFund starts with. They are sized for 2 members; the draft page resizes them to
 * the real member count (draftPolicy.ts), and the creator can change them there.
 */
export function startingPolicy(template: FundTemplate): FundPolicy {
  return sharedPolicyPreset(startingPreset(template), 2);
}
