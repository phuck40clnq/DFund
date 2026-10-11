import { formatUnits, parseUnits } from "viem";

export const TOKEN_DECIMALS = 6;
export const TOKEN_SYMBOL = "tUSD";
export const MAX_MEMBERS = 20;

/** Indexed by the `State` enum of CommunityFund. */
export const proposalStateLabels = [
  "Đang bỏ phiếu",
  "Đã duyệt, chờ chi",
  "Bị bác",
  "Hết hạn",
  "Đã thực thi",
  "Bị thay thế",
  "Đang chờ thực thi",
  "Đã hủy",
  "Bị phủ quyết",
] as const;

/** Indexed by the `Kind` enum of CommunityFund. */
export const proposalKindLabels = [
  "Chi tiền",
  "Thêm thành viên",
  "Loại thành viên",
  "Đổi ngưỡng duyệt",
  "Đổi chính sách duyệt chi",
  "Thay ví thành viên",
] as const;

export function shortAddress(value: string): string {
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

export function formatToken(value: bigint): string {
  return `${formatUnits(value, TOKEN_DECIMALS)} ${TOKEN_SYMBOL}`;
}

/** Parses a user-typed amount without going through floating point. */
export function parseTokenAmount(value: string): bigint {
  const text = value.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(text)) throw new Error("Số tiền không hợp lệ");
  if ((text.split(".")[1] ?? "").length > TOKEN_DECIMALS)
    throw new Error(`Số tiền chỉ được có tối đa ${TOKEN_DECIMALS} chữ số thập phân`);
  const amount = parseUnits(text, TOKEN_DECIMALS);
  if (amount <= 0n) throw new Error("Số tiền phải lớn hơn 0");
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
  if (seconds % 86400 === 0) return `${seconds / 86400} ngày`;
  if (seconds % 3600 === 0) return `${seconds / 3600} giờ`;
  return `${Math.round(seconds / 60)} phút`;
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
  if (!values.every(whole)) return "Các giá trị chính sách phải là số nguyên không âm";
  if (policy.largeSpendBps > 10_000) return "Tỷ lệ chi lớn tối đa là 100% số dư";
  if (policy.largeThreshold > MAX_MEMBERS || policy.vetoThreshold > MAX_MEMBERS)
    return `Số phiếu tối đa là ${MAX_MEMBERS}`;
  if ((policy.largeSpendBps !== 0) !== (policy.largeThreshold !== 0))
    return "Phải đặt cả tỷ lệ chi lớn và số phiếu cho khoản chi lớn, hoặc để trống cả hai";
  if (policy.timelock !== 0 && (policy.timelock < MIN_TIMELOCK || policy.timelock > MAX_TIMELOCK))
    return "Thời gian chờ phải từ 1 phút đến 14 ngày";
  if (policy.vetoThreshold !== 0 && policy.timelock === 0)
    return "Quyền phủ quyết cần có thời gian chờ";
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

export const policyPresetLabels: Record<PolicyPresetId, { title: string; hint: string }> = {
  simple: {
    title: "Đơn giản",
    hint: "Đủ ngưỡng phiếu là chi được ngay. Hợp với nhóm bạn thân, khoản nhỏ.",
  },
  balanced: {
    title: "Cân bằng (khuyến nghị)",
    hint: "Khoản lớn cần nhiều phiếu hơn; mọi khoản chi chờ 24 giờ và có thể bị phủ quyết.",
  },
  strict: {
    title: "Nghiêm ngặt",
    hint: "Khoản chi trên 10% số dư cần tất cả thành viên; chờ 3 ngày. Hợp với quỹ lớn.",
  },
};

/** Plain-language summary of a policy, one sentence per rule. */
export function describePolicy(policy: FundPolicy, members: number, threshold: number): string[] {
  const lines: string[] = [];
  if (policy.largeSpendBps === 0) {
    lines.push(`Mọi khoản chi cần ${threshold}/${members} phiếu đồng ý.`);
  } else {
    const strict = Math.max(threshold, Math.min(policy.largeThreshold, members));
    lines.push(
      `Khoản chi đến ${policy.largeSpendBps / 100}% số dư quỹ cần ${threshold}/${members} phiếu.`,
      `Khoản chi lớn hơn, và mọi thay đổi luật quỹ, cần ${strict}/${members} phiếu.`,
    );
  }
  if (policy.timelock === 0) {
    lines.push("Đủ phiếu là thực thi được ngay, không có thời gian chờ.");
  } else {
    lines.push(
      `Sau khi đủ phiếu, đề xuất phải chờ ${formatDuration(policy.timelock)} rồi mới thực thi. Trong lúc chờ, thành viên có thể rời quỹ và nhận phần của mình.`,
    );
    lines.push(
      policy.vetoThreshold === 0
        ? "Không có quyền phủ quyết."
        : `Trong thời gian chờ, ${policy.vetoThreshold} thành viên phủ quyết là chặn được đề xuất.`,
    );
  }
  lines.push("Người đề xuất có thể hủy đề xuất của mình bất cứ lúc nào trước khi thực thi.");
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
