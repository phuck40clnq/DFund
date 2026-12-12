// ADR-014 #13: Base Sepolia only. Ask the server for test ETH only when this transaction's fee is not covered.
export type TestGasReads = {
  balance(): Promise<bigint>;
  /** Estimated gas × max fee per gas for the transaction about to be signed. */
  fee(): Promise<bigint>;
  drip(): Promise<unknown>;
  /** Shows "Getting test ETH…" before the drip, which can take up to a minute. */
  onDrip(): void;
};

/** Never throws: if anything fails here the wallet uses its own ETH and reports its own error. */
export async function topUpTestGas(reads: TestGasReads) {
  let balance: bigint;
  try {
    balance = await reads.balance();
  } catch {
    return "skipped" as const;
  }
  const fee = await reads.fee().catch(() => null);
  // Wallets often price the fee above the estimate, so keep a 2× margin.
  if (fee === null ? balance > 0n : balance >= fee * 2n) return "enough" as const;
  reads.onDrip();
  try {
    await reads.drip();
    return "dripped" as const;
  } catch {
    return "skipped" as const;
  }
}
