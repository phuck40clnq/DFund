import { sharedPolicyPreset, type FundPolicy, type FundTemplate } from "@dfund/shared";

/**
 * Rules a new SharedFund starts with (O14, revised 9/12/2026): Friends starts on "Simple",
 * Club on "Balanced". The creator can change them on the draft page.
 */
export function startingPolicy(template: FundTemplate): FundPolicy {
  return sharedPolicyPreset(template === "friends" ? "simple" : "balanced", 2);
}
