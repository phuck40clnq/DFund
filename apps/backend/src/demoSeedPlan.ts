import type { PasswordAccount } from "./passwords.js";

export type SeedAccount = PasswordAccount & { password: string; index: number };
export type SeedDonation = { account: number; amount: number; id?: string };
export type SeedFund = {
  id: string;
  organizationId: string;
  name: string;
  members: number;
  approvers: number;
  donations: SeedDonation[];
};
export type DemoSeedManifest = {
  version: 1;
  batchId: string;
  createdAt: string;
  accounts: SeedAccount[];
  funds: SeedFund[];
  creditBatches?: { id: string; amounts: { account: number; amount: number }[] }[];
};

export function amountCents(amount: number) {
  const cents = Math.round(amount * 100);
  if (
    !Number.isFinite(amount) ||
    !Number.isSafeInteger(cents) ||
    cents <= 0 ||
    Math.abs(amount * 100 - cents) > 1e-7
  )
    throw new Error("Seed amounts must be positive with at most two decimal places");
  return cents;
}

export const seedTokenAmount = (amount: number) => BigInt(amountCents(amount)) * 10000n;
export const totalSeedDonations = (donations: SeedDonation[]) =>
  donations.reduce((sum, d) => sum + amountCents(d.amount), 0) / 100;
export const seedDonationKey = (fund: number, donation: SeedDonation) =>
  donation.id ?? `${fund}-${donation.account}`;

export function fundSpecs() {
  return [
    { name: "Pocket Fund", members: 5, approvers: 2, amounts: [20, 10, 5] },
    { name: "Study Circle", members: 12, approvers: 3, amounts: [100, 50, 25, 10, 10, 5, 5, 5] },
    {
      name: "Student Club",
      members: 30,
      approvers: 5,
      amounts: Array.from({ length: 20 }, (_, i) =>
        i === 0 ? 1000 : i < 3 ? 500 : i < 8 ? 200 : 50,
      ),
    },
    {
      name: "Community Library",
      members: 55,
      approvers: 7,
      amounts: Array.from({ length: 35 }, (_, i) =>
        i === 0 ? 2000 : i < 3 ? 1000 : i < 10 ? 500 : 100,
      ),
    },
    {
      name: "Emergency Support",
      members: 80,
      approvers: 11,
      amounts: Array.from({ length: 60 }, (_, i) =>
        i === 0 ? 5000 : i < 4 ? 2000 : i < 15 ? 500 : 100,
      ),
    },
    {
      name: "Regional Development",
      members: 90,
      approvers: 20,
      amounts: Array.from({ length: 75 }, (_, i) =>
        i === 0 ? 10000 : i < 5 ? 5000 : i < 20 ? 1000 : 200,
      ),
    },
  ];
}

export function validateSeedManifest(manifest: DemoSeedManifest) {
  if (
    manifest.version !== 1 ||
    !/^[0-9a-f-]{36}$/.test(manifest.batchId) ||
    manifest.accounts.length !== 100 ||
    manifest.funds.length !== 6
  )
    throw new Error("Invalid demo seed manifest");
  const names = new Set<string>(),
    addresses = new Set<string>();
  for (const [index, account] of manifest.accounts.entries()) {
    if (
      account.index !== index ||
      !/^demo26_\d{3}$/.test(account.username) ||
      !/^0x[0-9a-f]{40}$/.test(account.address) ||
      !/^[\u0020-\u007e]{8,128}$/.test(account.password) ||
      names.has(account.username) ||
      addresses.has(account.address)
    )
      throw new Error("Invalid or duplicate seed account");
    names.add(account.username);
    addresses.add(account.address);
  }
  const operationKeys = new Set<string>();
  for (const [fundIndex, fund] of manifest.funds.entries()) {
    if (
      fund.members < fund.approvers ||
      fund.members > 100 ||
      fund.approvers < 2 ||
      fund.approvers > 20 ||
      new Set(fund.donations.map((d) => d.id ?? `legacy-${d.account}`)).size !==
        fund.donations.length
    )
      throw new Error("Invalid seed fund membership");
    for (const donation of fund.donations) {
      const operation = seedDonationKey(fundIndex, donation);
      if (operationKeys.has(operation))
        throw new Error("Invalid seed fund membership: duplicate operation key");
      operationKeys.add(operation);
      if (
        !Number.isInteger(donation.account) ||
        donation.account < 0 ||
        donation.account >= fund.members ||
        (donation.id !== undefined && !/^[a-z0-9-]{1,64}$/.test(donation.id))
      )
        throw new Error("Invalid seed donation");
      amountCents(donation.amount);
    }
  }
  const credits = manifest.creditBatches ?? [];
  if (new Set(credits.map((batch) => batch.id)).size !== credits.length)
    throw new Error("Duplicate seed credit batch");
  for (const batch of credits) {
    if (
      !/^[a-z0-9-]{1,32}$/.test(batch.id) ||
      new Set(batch.amounts.map((a) => a.account)).size !== batch.amounts.length
    )
      throw new Error("Invalid seed credit batch");
    for (const credit of batch.amounts) {
      if (!Number.isInteger(credit.account) || credit.account < 0 || credit.account >= 100)
        throw new Error("Invalid seed credit recipient");
      amountCents(credit.amount);
    }
  }
}
