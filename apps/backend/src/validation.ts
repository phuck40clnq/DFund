import { createHash } from "node:crypto";
import { getAddress, isAddress, type Address, type Hex } from "viem";

/** An error whose message is safe to show to the user, with the HTTP status to send. */
export class ClientError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "ClientError";
    this.statusCode = statusCode;
  }
}

export type Body = Record<string, unknown>;
export const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export function addressOf(value: unknown): Address {
  if (typeof value !== "string" || !isAddress(value))
    throw new ClientError("Invalid wallet address");
  return getAddress(value);
}

export function textOf(value: unknown, min: number, max: number, label: string): string {
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max) {
    throw new ClientError(`${label} must contain between ${min} and ${max} characters`);
  }
  return value.trim();
}

export function numberOf(value: unknown, min: number, max: number, label: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new ClientError(`${label} must be between ${min}–${max}`);
  }
  return value;
}

export function hexOf(value: unknown, bytes: number, label: string): Hex {
  if (typeof value !== "string" || !new RegExp(`^0x[0-9a-fA-F]{${bytes * 2}}$`).test(value))
    throw new ClientError(`${label} is invalid`);
  return value as Hex;
}

/** Rejects malformed ids before they reach a uuid column, where they would surface as a 500. */
export function uuidOf(value: unknown, notFound: string): string {
  if (
    typeof value !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  )
    throw new ClientError(notFound, 404);
  return value.toLowerCase();
}

/** Fixed-window request counter kept in memory; enough for a single backend process. */
export function createRateLimiter(limit: number, windowMs: number, now = () => Date.now()) {
  const windows = new Map<string, { count: number; resetAt: number }>();
  return function allow(key: string): boolean {
    const time = now();
    if (windows.size > 10_000) {
      for (const [name, window] of windows) if (window.resetAt <= time) windows.delete(name);
    }
    const window = windows.get(key);
    if (!window || window.resetAt <= time) {
      windows.set(key, { count: 1, resetAt: time + windowMs });
      return true;
    }
    window.count += 1;
    return window.count <= limit;
  };
}
