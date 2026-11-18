import {
  amountCents,
  totalSeedDonations,
  validateSeedManifest,
  type DemoSeedManifest,
} from "./demoSeedPlan.js";

export function addVariedSeedActivity(source: DemoSeedManifest) {
  validateSeedManifest(source);
  const manifest = structuredClone(source);
  if (manifest.creditBatches?.some((batch) => batch.id === "activity-v2")) return manifest;
  let state = 0x6a3f92c1;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const counts = [7, 13, 33, 57, 81, 93];
  const scales = [11, 38, 137, 315, 870, 1980];
  const creditedCents = new Map<number, number>();
  for (const [fundIndex, fund] of manifest.funds.entries()) {
    fund.members = Math.max(fund.members, counts[fundIndex] ?? fund.members);
    const previousDonors = new Set(fund.donations.map((d) => d.account));
    const start = fund.donations.length;
    for (let account = 0; account < fund.members; account++) {
      if (account !== 0 && random() > (previousDonors.has(account) ? 0.72 : 0.18)) continue;
      const repeats = account === 0 ? 4 : 1 + Math.floor(random() * 5);
      for (let payment = 0; payment < repeats; payment++) {
        const spread = random();
        let cents = Math.max(
          37,
          Math.round((scales[fundIndex] ?? 10) * 100 * (0.05 + spread * spread * 1.4)),
        );
        if (cents % 100 === 0) cents += 17;
        fund.donations.push({
          id: `r2-f${fundIndex}-u${account}-p${payment}`,
          account,
          amount: cents / 100,
        });
      }
    }
    if (Math.round(totalSeedDonations(fund.donations) * 100) % 100 === 0) {
      const last = fund.donations.at(-1);
      if (last) last.amount = (amountCents(last.amount) + 3) / 100;
    }
    for (const donation of fund.donations.slice(start))
      creditedCents.set(
        donation.account,
        (creditedCents.get(donation.account) ?? 0) + amountCents(donation.amount),
      );
  }
  manifest.creditBatches = [
    ...(manifest.creditBatches ?? []),
    {
      id: "activity-v2",
      amounts: [...creditedCents].map(([account, cents]) => ({
        account,
        amount: (cents + 1739 + account * 13) / 100,
      })),
    },
  ];
  validateSeedManifest(manifest);
  return manifest;
}
