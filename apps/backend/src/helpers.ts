import { createHash } from "node:crypto";
import type { FastifyRequest } from "fastify";
import { getAddress, isAddress, type Address } from "viem";
import { db } from "./db.js";

export type Body = Record<string, unknown>;
export const bodyOf = (request: FastifyRequest) => (request.body ?? {}) as Body;
export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export const cookieName = "dfund_session";

export function addressOf(value: unknown): Address {
  if (typeof value !== "string" || !isAddress(value)) throw new Error("Địa chỉ ví không hợp lệ");
  return getAddress(value);
}

export function textOf(value: unknown, min: number, max: number, label: string): string {
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max) {
    throw new Error(`${label} phải có từ ${min} đến ${max} ký tự`);
  }
  return value.trim();
}

export function numberOf(value: unknown, min: number, max: number, label: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${label} phải trong khoảng ${min}–${max}`);
  }
  return value;
}

export async function currentAddress(request: FastifyRequest): Promise<Address | null> {
  const session = request.cookies[cookieName];
  if (!session) return null;
  const result = await db.query<{ address: string }>(
    "SELECT address FROM sessions WHERE token_hash = $1 AND expires_at > now()",
    [hash(session)],
  );
  return result.rows[0] ? getAddress(result.rows[0].address) : null;
}

export async function requireAddress(request: FastifyRequest): Promise<Address> {
  const address = await currentAddress(request);
  if (!address) throw new Error("Bạn cần đăng nhập và xác minh ví");
  return address;
}
