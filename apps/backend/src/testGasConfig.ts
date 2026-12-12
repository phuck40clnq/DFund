// Test-ETH drip limits (ADR-014 #5). No database or chain imports, so deploy scripts can share it.
import { createHmac } from "node:crypto";
import { isIP } from "node:net";

export type GasDripConfig = {
  amount: bigint;
  minimumBalance: bigint;
  reserve: bigint;
  dailyCap: number;
  networkDailyCap: number;
};

/** ADR-014 #5: 0.001 ETH by default, at most 0.01 ETH per drip and 500 drips a day. */
export function gasDripConfig(
  env: Record<string, string | undefined> = process.env,
): GasDripConfig {
  const raw = env.FAUCET_DRIP_WEI ?? "1000000000000000";
  if (!/^[1-9]\d{0,17}$/.test(raw) || BigInt(raw) > 10n ** 16n)
    throw new Error("FAUCET_DRIP_WEI must be a whole number of wei, at most 0.01 ETH");
  const dailyCap = Number(env.FAUCET_DAILY_CAP ?? 50);
  if (!Number.isInteger(dailyCap) || dailyCap < 1 || dailyCap > 500)
    throw new Error("FAUCET_DAILY_CAP must be a whole number from 1 to 500");
  const amount = BigInt(raw);
  return { amount, minimumBalance: amount / 5n, reserve: 10n ** 15n, dailyCap, networkDailyCap: 3 };
}

/** The network an IP belongs to: the IPv4 address, or the IPv6 /64 one home or phone usually gets. */
export function networkOf(ip: string): string {
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapped?.[1]) return mapped[1];
  if (isIP(ip) !== 6 || ip.includes(".")) return ip;
  const [head = "", tail] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups =
    tail === undefined
      ? left
      : [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right];
  return `${groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(":")}::/64`;
}

/** Keyed hash of the client's network, so the database never holds an IP address. */
export const dripNetworkKey = (ip: string, key: string) =>
  createHmac("sha256", key).update(networkOf(ip)).digest("hex");
