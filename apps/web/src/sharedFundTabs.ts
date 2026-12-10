import type { FundTemplate } from "@dfund/shared";

export type SharedFundTab = "overview" | "requests" | "history";

/**
 * Tabs of a SharedFund page (05-app.md SC-03). Requests is a club feature, shown to whoever the API lets read
 * the fund (`requireFundMember`): a member on-chain or a community member of the fund. Outsiders do not see it.
 * Until the profile and that answer arrive, the tab stays hidden instead of flashing.
 */
export function sharedFundTabs(
  template: FundTemplate | undefined,
  canSeeRequests: boolean,
): [SharedFundTab, string][] {
  return [
    ["overview", "Overview"],
    ...(template === "club" && canSeeRequests
      ? [["requests", "Requests"] as [SharedFundTab, string]]
      : []),
    ["history", "Activity"],
  ];
}

/**
 * Access after a failed call guarded by `requireFundMember`: 401 or 403 means no access. Any other failure
 * (network, server) says nothing about access, so the previous answer stands.
 */
export function accessAfterFailure(error: unknown, previous: boolean): boolean {
  const status =
    typeof error === "object" && error !== null && "status" in error ? error.status : undefined;
  return status === 401 || status === 403 ? false : previous;
}
