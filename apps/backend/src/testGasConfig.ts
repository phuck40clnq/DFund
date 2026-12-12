// Test-ETH drip limits (ADR-014 #5). No database or chain imports, so deploy scripts can share it.
export type GasDripConfig = {
  amount: bigint;
  minimumBalance: bigint;
  reserve: bigint;
  dailyCap: number;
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
  return { amount, minimumBalance: amount / 5n, reserve: 10n ** 15n, dailyCap };
}
