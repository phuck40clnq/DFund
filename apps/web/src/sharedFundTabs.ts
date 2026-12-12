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

/** Access as soon as the fund loads: an on-chain member always has it; others keep the last answer. */
export function requestsAccessOnLoad(isMember: boolean, previous: boolean): boolean {
  return isMember || previous;
}

/** The fund profile after a refresh: a failed read (`null`) keeps the last one, so the tabs stay. */
export function profileAfterRefresh<T>(next: T | null, previous: T | null): T | null {
  return next ?? previous;
}

/**
 * Whether the Requests tab shows only requests with an on-chain proposal. The view lives in the URL
 * (`view=onchain`), as the old fund page keeps `tab=proposals`, so a reload or a link keeps it.
 */
export function requestsOnChainOnly(params: URLSearchParams): boolean {
  return params.get("view") === "onchain";
}

/** URL search params after pressing the Requests tab's "On-chain" / "All requests" button. */
export function toggledRequestsView(onChainOnly: boolean): Record<string, string> {
  return onChainOnly ? { tab: "requests" } : { tab: "requests", view: "onchain" };
}
