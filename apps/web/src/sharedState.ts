// Pure helpers for SharedFund proposals: the state table of docs/plan-1112/05-app.md §5.4, no network.

/** `SharedFund.Kind` (03-contract.md §7.5): the old kinds, plus `Dissolve`. */
export const SharedKind = {
  Spend: 0,
  AddMember: 1,
  RemoveMember: 2,
  SetThreshold: 3,
  SetPolicy: 4,
  ReplaceMember: 5,
  Dissolve: 6,
} as const;

/** `SharedFund.State` (03-contract.md §4.1). */
export const SharedState = {
  Active: 0,
  Rejected: 1,
  Expired: 2,
  Timelocked: 3,
  Executable: 4,
  Executed: 5,
  Cancelled: 6,
  Vetoed: 7,
  Superseded: 8,
} as const;

/** Open means it can still change the money: voting, waiting or ready (05-app.md §5.5). */
export const sharedOpenStates: readonly number[] = [
  SharedState.Active,
  SharedState.Timelocked,
  SharedState.Executable,
];

export type Tone = "amber" | "red" | "gray" | "blue" | "green" | "";

/**
 * Label, tone and the moment that matters for a SharedFund proposal, by wall-clock time (05-app.md §5.4, SC-08).
 * Anvil only mines on demand, so `state()` at the latest block can lag; the clock decides what the page shows.
 */
export function stateView(
  state: number,
  proposal: {
    deadline: bigint;
    executableAt: bigint;
    executionDeadline: bigint;
    approvedAt: bigint;
  },
  nowSeconds: number,
): { state: number; label: string; tone: Tone; until?: number; untilLabel?: string } {
  const at = (value: bigint) => Number(value);
  let shown = state;
  if (state === SharedState.Active && nowSeconds >= at(proposal.deadline))
    shown = SharedState.Expired;
  if (state === SharedState.Timelocked && nowSeconds >= at(proposal.executableAt))
    shown = SharedState.Executable;
  if (shown === SharedState.Executable && nowSeconds >= at(proposal.executionDeadline))
    shown = SharedState.Expired;
  switch (shown) {
    case SharedState.Active:
      return {
        state: shown,
        label: "Voting",
        tone: "amber",
        until: at(proposal.deadline),
        untilLabel: "left to vote",
      };
    case SharedState.Rejected:
      return { state: shown, label: "Rejected", tone: "red" };
    case SharedState.Expired:
      return proposal.approvedAt === 0n
        ? { state: shown, label: "Voting expired", tone: "gray" }
        : { state: shown, label: "Execution window missed", tone: "red" };
    case SharedState.Timelocked:
      return {
        state: shown,
        label: "Waiting",
        tone: "blue",
        until: at(proposal.executableAt),
        untilLabel: "until it can be executed",
      };
    case SharedState.Executable:
      return {
        state: shown,
        label: "Ready to execute",
        tone: "green",
        until: at(proposal.executionDeadline),
        untilLabel: "left to execute",
      };
    case SharedState.Executed:
      return { state: shown, label: "Executed", tone: "" };
    case SharedState.Cancelled:
      return { state: shown, label: "Cancelled", tone: "gray" };
    case SharedState.Vetoed:
      return { state: shown, label: "Vetoed", tone: "red" };
    default:
      return { state: shown, label: "Superseded", tone: "gray" };
  }
}

/** "1 h 05 min", "1:42", "3 days 4 h": a remaining time, from whole seconds. */
export function formatRemaining(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const rest = s % 60;
  if (days) return `${days} ${days === 1 ? "day" : "days"} ${hours} h`;
  if (hours) return `${hours} h ${String(minutes).padStart(2, "0")} min`;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}
