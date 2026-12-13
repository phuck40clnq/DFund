/** Units as a share of the fund after the contribution, e.g. "80,000,000 (your share: 61.53%)". */
export function ownershipText(units: bigint, mine: bigint, total: bigint): string {
  const after = total + units;
  const basisPoints = after > 0n ? ((mine + units) * 10_000n) / after : 0n;
  return `${units.toLocaleString("en-US")} (your share: ${Number(basisPoints) / 100}%)`;
}
