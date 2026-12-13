import { formatUnits, parseUnits } from "viem";

export const TOKEN_DECIMALS = 6;
export const TOKEN_SYMBOL = "$";
export const MAX_MEMBERS = 20;

/** Indexed by the `State` enum of CommunityFund. */
export const proposalStateLabels = [
  "Voting",
  "Approved",
  "Rejected",
  "Expired",
  "Executed",
  "Superseded",
  "Queued",
  "Cancelled",
  "Vetoed",
] as const;

/** Indexed by the `Kind` enum of CommunityFund. */
export const proposalKindLabels = [
  "Payment",
  "Add approver",
  "Remove approver",
  "Change required approvals",
  "Update approval policy",
  "Replace wallet",
] as const;

export function shortAddress(value: string): string {
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

export function formatToken(value: bigint): string {
  const negative = value < 0n;
  const formatted = formatUnits(negative ? -value : value, TOKEN_DECIMALS);
  return `${negative ? "-" : ""}${TOKEN_SYMBOL}${formatted}`;
}

/** Parses a user-typed amount without going through floating point. */
export function parseTokenAmount(value: string): bigint {
  const text = value.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(text)) throw new Error("Enter a valid amount");
  if ((text.split(".")[1] ?? "").length > TOKEN_DECIMALS)
    throw new Error(`Amounts support up to ${TOKEN_DECIMALS} decimal places`);
  const amount = parseUnits(text, TOKEN_DECIMALS);
  if (amount <= 0n) throw new Error("Enter an amount greater than zero");
  return amount;
}

/** Smallest approval count that is still a strict majority of `members`. */
export function minThreshold(members: number): number {
  return Math.floor(members / 2) + 1;
}

export function isValidThreshold(threshold: number, members: number): boolean {
  return Number.isInteger(threshold) && threshold >= minThreshold(members) && threshold <= members;
}

/** Keeps a saved threshold usable after the member count changed. */
export function clampThreshold(threshold: number, members: number): number {
  return Math.min(Math.max(threshold, minThreshold(members)), Math.max(members, 1));
}

export function formatDuration(seconds: number): string {
  if (seconds % 86400 === 0) return `${seconds / 86400} ${seconds === 86400 ? "day" : "days"}`;
  if (seconds % 3600 === 0) return `${seconds / 3600} ${seconds === 3600 ? "hour" : "hours"}`;
  return `${Math.round(seconds / 60)} ${Math.round(seconds / 60) === 1 ? "minute" : "minutes"}`;
}

/** Matches `CommunityFund.State`. */
export const ProposalState = {
  Active: 0,
  Approved: 1,
  Rejected: 2,
  Expired: 3,
  Executed: 4,
  Superseded: 5,
  Queued: 6,
  Cancelled: 7,
  Vetoed: 8,
} as const;

/**
 * How a fund approves payouts, besides the plain vote threshold. Every field is optional (0 turns it off) and
 * mirrors `CommunityFund.Policy`.
 */
export type FundPolicy = {
  /** A payout above this share of the balance (in basis points) needs `largeThreshold` approvals. 0 = off. */
  largeSpendBps: number;
  /** Approvals needed for a large payout and for every rule change, once tiers are on. */
  largeThreshold: number;
  /** Seconds an approved proposal waits in the queue before it can be executed. 0 = execute at once. */
  timelock: number;
  /** Vetoes that block a queued proposal. 0 = no veto; needs a timelock. */
  vetoThreshold: number;
};

export const NO_POLICY: FundPolicy = {
  largeSpendBps: 0,
  largeThreshold: 0,
  timelock: 0,
  vetoThreshold: 0,
};
export const MIN_TIMELOCK = 60;
export const MAX_TIMELOCK = 14 * 86400;

/** Same rules as `CommunityFund._checkPolicy`; returns a Vietnamese reason or null when valid. */
export function policyError(policy: FundPolicy): string | null {
  const whole = (value: number) => Number.isInteger(value) && value >= 0;
  const values = [
    policy.largeSpendBps,
    policy.largeThreshold,
    policy.timelock,
    policy.vetoThreshold,
  ];
  if (!values.every(whole)) return "Policy values must be non-negative integers";
  if (policy.largeSpendBps > 10_000) return "The large-payment threshold cannot exceed 100%";
  if (policy.largeThreshold > MAX_MEMBERS || policy.vetoThreshold > MAX_MEMBERS)
    return `The maximum approval count is ${MAX_MEMBERS}`;
  if ((policy.largeSpendBps !== 0) !== (policy.largeThreshold !== 0))
    return "Set both the large-payment percentage and its approval threshold, or disable both";
  if (policy.timelock !== 0 && (policy.timelock < MIN_TIMELOCK || policy.timelock > MAX_TIMELOCK))
    return "The waiting period must be between 1 minute and 14 days";
  if (policy.vetoThreshold !== 0 && policy.timelock === 0) return "Vetoes require a waiting period";
  return null;
}

/** The `value` of a `SetPolicy` proposal. */
export function packPolicy(policy: FundPolicy): bigint {
  return (
    BigInt(policy.largeSpendBps) |
    (BigInt(policy.largeThreshold) << 32n) |
    (BigInt(policy.timelock) << 64n) |
    (BigInt(policy.vetoThreshold) << 96n)
  );
}

export function unpackPolicy(packed: bigint): FundPolicy {
  const field = (shift: bigint) => Number((packed >> shift) & 0xffffffffn);
  return {
    largeSpendBps: field(0n),
    largeThreshold: field(32n),
    timelock: field(64n),
    vetoThreshold: field(96n),
  };
}

export const samePolicy = (a: FundPolicy, b: FundPolicy) =>
  a.largeSpendBps === b.largeSpendBps &&
  a.largeThreshold === b.largeThreshold &&
  a.timelock === b.timelock &&
  a.vetoThreshold === b.vetoThreshold;

/**
 * Approvals a proposal needs under `policy`, mirroring `CommunityFund._required`. Pass `spend` for a payout and
 * null for a rule change (which always takes the stricter tier).
 */
export function requiredApprovals(
  policy: FundPolicy,
  threshold: number,
  members: number,
  spend: { amount: bigint; balance: bigint } | null,
): number {
  if (policy.largeSpendBps === 0) return threshold;
  const large =
    spend === null || spend.amount > (spend.balance * BigInt(policy.largeSpendBps)) / 10_000n;
  return large ? Math.max(threshold, Math.min(policy.largeThreshold, members)) : threshold;
}

export type PolicyPresetId = "simple" | "balanced" | "strict";

/** Suggested policies, sized to the number of members who will be in the fund. */
export function policyPreset(id: PolicyPresetId, members: number): FundPolicy {
  const n = Math.max(members, 2);
  const twoThirds = Math.min(n, Math.max(minThreshold(n), Math.ceil((n * 2) / 3)));
  const third = Math.max(1, Math.ceil(n / 3));
  if (id === "balanced")
    return {
      largeSpendBps: 3000,
      largeThreshold: twoThirds,
      timelock: 86400,
      vetoThreshold: third,
    };
  if (id === "strict")
    return { largeSpendBps: 1000, largeThreshold: n, timelock: 3 * 86400, vetoThreshold: third };
  return NO_POLICY;
}

/** SharedFund always waits: its policy is the old one with a waiting period of at least 1 minute. */
export function sharedPolicyError(policy: FundPolicy): string | null {
  const problem = policyError(policy);
  if (problem) return problem;
  if (policy.timelock < MIN_TIMELOCK)
    return "The waiting period must be between 1 minute and 14 days";
  return null;
}

/** Default policy of a new SharedFund draft: the "simple" tier (03-contract.md §2.3). */
export const SHARED_SIMPLE_POLICY: FundPolicy = {
  largeSpendBps: 0,
  largeThreshold: 0,
  timelock: 3600,
  vetoThreshold: 0,
};

/** Suggested SharedFund policies (03-contract.md §2.3): like `policyPreset`, but "simple" waits 1 hour. */
export function sharedPolicyPreset(id: PolicyPresetId, members: number): FundPolicy {
  return id === "simple" ? SHARED_SIMPLE_POLICY : policyPreset(id, members);
}

export const policyPresetLabels: Record<PolicyPresetId, { title: string; hint: string }> = {
  simple: {
    title: "Simple",
    hint: "Execute as soon as enough approvals are received. Best for small, trusted groups.",
  },
  balanced: {
    title: "Balanced (recommended)",
    hint: "Large payments need more approvals. All payments wait 24 hours and can be vetoed.",
  },
  strict: {
    title: "Strict",
    hint: "Payments over 10% of the balance need unanimous approval and wait 3 days.",
  },
};

/** Labels for SharedFund levels: like `policyPresetLabels`, but its "simple" waits (03-contract §2.3). */
export const sharedPolicyPresetLabels: Record<PolicyPresetId, { title: string; hint: string }> = {
  ...policyPresetLabels,
  simple: {
    title: "Simple",
    hint: `Payments wait ${formatDuration(SHARED_SIMPLE_POLICY.timelock)} after enough approvals. Best for small, trusted groups.`,
  },
};

/** Plain-language summary of a policy, one sentence per rule. */
export function describePolicy(policy: FundPolicy, members: number, threshold: number): string[] {
  const lines: string[] = [];
  if (policy.largeSpendBps === 0) {
    lines.push(`Every payment needs ${threshold}/${members} approvals.`);
  } else {
    const strict = Math.max(threshold, Math.min(policy.largeThreshold, members));
    lines.push(
      `Payments up to ${policy.largeSpendBps / 100}% of the balance need ${threshold}/${members} approvals.`,
      `Larger payments and rule changes need ${strict}/${members} approvals.`,
    );
  }
  if (policy.timelock === 0) {
    lines.push("Approved proposals can execute immediately.");
  } else {
    lines.push(
      `After approval, proposals must wait ${formatDuration(policy.timelock)} before execution.`,
    );
    lines.push(
      policy.vetoThreshold === 0
        ? "Vetoes are disabled."
        : `During the waiting period, blocking the proposal requires ${policy.vetoThreshold} veto ${policy.vetoThreshold === 1 ? "vote" : "votes"}.`,
    );
  }
  lines.push("The proposer can cancel before execution.");
  return lines;
}

/** Brings a saved policy back in range after the member count or threshold changed. */
export function fitPolicy(policy: FundPolicy, members: number, threshold: number): FundPolicy {
  const next = { ...policy };
  if (next.largeSpendBps !== 0)
    next.largeThreshold = Math.min(Math.max(next.largeThreshold, threshold), Math.max(members, 1));
  if (next.vetoThreshold !== 0)
    next.vetoThreshold = Math.min(next.vetoThreshold, Math.max(members, 1));
  return next;
}

/** Matches `CommunityFund.Kind`. */
export const ProposalKind = {
  Spend: 0,
  AddMember: 1,
  RemoveMember: 2,
  SetThreshold: 3,
  SetPolicy: 4,
  ReplaceMember: 5,
} as const;

/** Matches `CommunityFund.RECOVERY_DELAY`: how long a member replacement always waits. */
export const RECOVERY_DELAY = 3 * 86400;

/** Seconds a proposal of `kind` waits in the queue; 0 means it can be executed as soon as it is approved. */
export function waitFor(policy: FundPolicy, kind: number): number {
  return kind === ProposalKind.ReplaceMember
    ? Math.max(policy.timelock, RECOVERY_DELAY)
    : policy.timelock;
}

/** "1 proposal", "2 proposals"; pass the plural when it is not the word plus "s". */
export function counted(count: number | bigint, singular: string, plural = `${singular}s`): string {
  return `${count} ${count == 1 ? singular : plural}`;
}
