import { samePolicy, type FundPolicy, type FundTemplate, type PolicyPresetId } from "@dfund/shared";
import { startingPreset } from "./startingPolicy.ts";

/** `sharedPolicyPreset` for a SharedFund draft, `policyPreset` for an old fund (fallback mode). */
export type PresetFn = (id: PolicyPresetId, members: number) => FundPolicy;
/** A suggested level as the draft stores it (`drafts.policy_preset`); "demo" exists on the local chain. */
export type DraftPresetId = PolicyPresetId | "demo";

/** Waiting period of "Demo: wait 2 minutes" (05-app SC-02, local chain only). */
export const DEMO_TIMELOCK = 120;

export function isDraftPresetId(value: unknown): value is DraftPresetId {
  return value === "simple" || value === "balanced" || value === "strict" || value === "demo";
}

/**
 * SC-02: the rules of a suggested level, sized to the real member count, never to a fixed number.
 * "demo" is the template's starting level with a 120-second wait.
 */
export function presetPolicy(
  id: DraftPresetId,
  template: FundTemplate,
  members: number,
  preset: PresetFn,
): FundPolicy {
  if (id === "demo")
    return { ...preset(startingPreset(template), members), timelock: DEMO_TIMELOCK };
  return preset(id, members);
}

/**
 * The level `policy` is exactly, for the current member count, among the levels on offer. Null
 * means the rules were set by hand: they are kept as they are when members join.
 */
export function presetAt(
  policy: FundPolicy,
  template: FundTemplate,
  members: number,
  preset: PresetFn,
  ids: readonly DraftPresetId[],
): DraftPresetId | null {
  return ids.find((id) => samePolicy(presetPolicy(id, template, members, preset), policy)) ?? null;
}
