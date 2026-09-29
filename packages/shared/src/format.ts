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
] as const;

/** Indexed by the `Kind` enum of CommunityFund. */
export const proposalKindLabels = [
  "Chi tiền",
  "Thêm thành viên",
  "Loại thành viên",
  "Đổi ngưỡng duyệt",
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
