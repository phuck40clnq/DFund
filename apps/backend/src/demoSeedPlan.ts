import { resolve } from "node:path";
import type { PasswordAccount } from "./passwords.js";
import type { FundTemplate, FundTheme } from "@dfund/shared";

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

// ---------------------------------------------------------------------------------------------
// plan-1112 S5: demo funds on SharedFund (docs/plan-1112/08-demo.md §2, 05-app.md §4.4).
// Names are invented. Amounts are whole tUSD. Seed accounts 0 and 1 (A′, C′) are left for the
// fallback scenario and never used here.

/** Themes for the six old club funds; their template stays `club` (05-app.md §4.4). */
const legacyThemes: Record<string, FundTheme> = {
  "Pocket Fund": "household",
  "Study Circle": "study",
  "Student Club": "community",
  "Community Library": "study",
  "Emergency Support": "charity",
  "Regional Development": "project",
};
export const legacySeedTheme = (name: string): FundTheme =>
  legacyThemes[name.replace(/^\[Demo\] /, "")] ?? "community";

export type DemoMoney = { account: number; amount: number };
export type DemoSpend = {
  title: string;
  details: string;
  recipient: number;
  amount: number;
  receipt: string;
  outcome: string;
};
/** A fund the import creates. The demo member (A) is always its first member. */
export type DemoNewFund = {
  key: string;
  name: string;
  description: string;
  template: FundTemplate;
  theme: FundTheme;
  creator: number;
  members: number[];
  threshold: number;
  /** Policy preset; "demo" is 120 s of waiting so the import can execute spends quickly. */
  policy: "balanced" | "demo";
  goal?: number;
  contributions: DemoMoney[];
  donations: DemoMoney[];
  spends: DemoSpend[];
};
/** Donations by seed accounts to a fund that A created in the app (QD1, QD2). */
export type DemoExistingFund = { key: string; theme: FundTheme; donations: DemoMoney[] };
export type DemoFundPlan = {
  existing: DemoExistingFund[];
  created: DemoNewFund[];
  /** Seed account that receives the 900 spend that A proposes in QD1. */
  qd1Recipient: number;
};

const range = (from: number, count: number, amount: number) =>
  Array.from({ length: count }, (_, i) => ({ account: from + i, amount }));

export function demoFundPlan(): DemoFundPlan {
  return {
    existing: [
      { key: "qd1", theme: "friends", donations: [{ account: 20, amount: 500 }] },
      { key: "qd2", theme: "charity", donations: range(22, 20, 250) },
    ],
    qd1Recipient: 21,
    created: [
      {
        key: "qd3",
        name: "Vườn cây khu phố Hoa Sữa",
        description: "Trồng và chăm cây xanh ở sân chung của khu phố. Dữ liệu demo, tiền thử.",
        template: "club",
        theme: "environment",
        creator: 2,
        members: [2, 3],
        threshold: 2,
        policy: "demo",
        goal: 5_000,
        contributions: [],
        donations: range(42, 10, 260),
        spends: [
          {
            title: "Cây giống và đất trồng đợt 1",
            details: "Mua 20 cây giống bóng mát và 10 bao đất trồng cho góc vườn phía đông.",
            recipient: 52,
            amount: 350,
            receipt:
              "BIÊN NHẬN MẪU — dữ liệu demo, tiền thử, không có giá trị\nCây giống bóng mát: 20 cây\nĐất trồng: 10 bao\nTổng: 350 tUSD\n",
            outcome: "Đã trồng xong 20 cây ở góc vườn phía đông.",
          },
          {
            title: "Bình tưới và dụng cụ làm vườn",
            details: "Mua 4 bình tưới, 2 bộ xẻng cuốc và găng tay cho buổi chăm vườn cuối tuần.",
            recipient: 53,
            amount: 250,
            receipt:
              "BIÊN NHẬN MẪU — dữ liệu demo, tiền thử, không có giá trị\nBình tưới: 4 cái\nBộ xẻng cuốc: 2 bộ\nGăng tay: 10 đôi\nTổng: 250 tUSD\n",
            outcome: "Dụng cụ đã giao cho nhóm chăm vườn, cất ở kho chung.",
          },
        ],
      },
      {
        key: "travel",
        name: "Chuyến biển Đà Nẵng",
        description: "Góp dần cho chuyến đi biển của nhóm vào mùa hè.",
        template: "friends",
        theme: "travel",
        creator: 4,
        members: [4, 5, 6, 7],
        threshold: 3,
        policy: "balanced",
        goal: 10_000,
        contributions: [
          { account: 4, amount: 900 },
          { account: 5, amount: 800 },
          { account: 6, amount: 700 },
          { account: 7, amount: 600 },
        ],
        donations: [],
        spends: [],
      },
      {
        key: "household",
        name: "Điện nước phòng 302",
        description: "Tiền điện, nước và internet chung của phòng.",
        template: "friends",
        theme: "household",
        creator: 8,
        members: [8, 9, 10],
        threshold: 3,
        policy: "balanced",
        contributions: range(8, 3, 150),
        donations: [],
        spends: [],
      },
      {
        key: "community",
        name: "CLB Guitar Phố Cũ",
        description: "Dây đàn, phòng tập và buổi diễn nhỏ cuối tháng của câu lạc bộ.",
        template: "club",
        theme: "community",
        creator: 11,
        members: [11, 12],
        threshold: 2,
        policy: "balanced",
        contributions: [],
        donations: range(54, 5, 100),
        spends: [],
      },
      {
        key: "study",
        name: "Học bổng Nhóm Học Tốt",
        description: "Học bổng nhỏ và sách tham khảo cho thành viên nhóm học.",
        template: "club",
        theme: "study",
        creator: 13,
        members: [13, 14],
        threshold: 2,
        policy: "balanced",
        contributions: [],
        donations: range(59, 8, 150),
        spends: [],
      },
      {
        key: "project",
        name: "Ứng dụng đổi sách cũ",
        description: "Chi phí máy chủ và in tờ rơi cho ứng dụng đổi sách cũ.",
        template: "club",
        theme: "project",
        creator: 15,
        members: [15, 16],
        threshold: 2,
        policy: "balanced",
        contributions: [],
        donations: range(67, 4, 200),
        spends: [],
      },
    ],
  };
}

const sum = (items: { amount: number }[]) => items.reduce((total, item) => total + item.amount, 0);
/** Common pool a created fund ends with, in whole tUSD. */
export const demoCommonPool = (fund: DemoNewFund) => sum(fund.donations) - sum(fund.spends);

export function validateDemoFundPlan(plan: DemoFundPlan) {
  const seed = (index: number) => {
    if (!Number.isInteger(index) || index < 2 || index >= 100)
      throw new Error("Demo funds use seed accounts 3 to 100 only");
  };
  seed(plan.qd1Recipient);
  const keys = new Set<string>();
  for (const fund of plan.existing) {
    if (keys.has(fund.key)) throw new Error("Duplicate demo fund key");
    keys.add(fund.key);
    fund.donations.forEach((d) => seed(d.account));
  }
  for (const fund of plan.created) {
    if (keys.has(fund.key) || !/^[a-z0-9]{1,16}$/.test(fund.key))
      throw new Error("Invalid demo fund key");
    keys.add(fund.key);
    const size = fund.members.length + 1;
    if (
      Buffer.byteLength(fund.name, "utf8") > 80 ||
      size > 20 ||
      new Set(fund.members).size !== fund.members.length ||
      !fund.members.includes(fund.creator) ||
      // The contract wants a majority: more than half of the members (03-contract.md).
      fund.threshold <= size / 2 ||
      fund.threshold > size ||
      (fund.template === "friends") !== fund.contributions.length > 0
    )
      throw new Error(`Invalid demo fund: ${fund.key}`);
    fund.members.forEach(seed);
    [...fund.contributions, ...fund.donations].forEach((m) => seed(m.account));
    for (const m of fund.contributions)
      if (!fund.members.includes(m.account)) throw new Error("Only members contribute to a fund");
    // Payments wait out the timelock in real time before `pnpm demo` starts the server, and
    // "balanced" waits a whole day.
    if (fund.spends.length > 0 && fund.policy !== "demo")
      throw new Error(`${fund.key}: a fund with payments needs the 2-minute demo policy`);
    for (const spend of fund.spends) {
      seed(spend.recipient);
      if (Buffer.byteLength(spend.title, "utf8") > 80 || spend.details.length < 10)
        throw new Error("Invalid demo spend");
    }
    if (demoCommonPool(fund) < 0) throw new Error("Demo spends exceed donations");
    for (const m of [...fund.contributions, ...fund.donations, ...fund.spends])
      if (!Number.isInteger(m.amount) || m.amount <= 0 || m.amount > 1000)
        throw new Error("Demo amounts are whole tUSD up to 1000");
  }
}

// Local paths and RPC. The overrides exist to rehearse on a throwaway chain and data directory.
export const seedDirectory = () =>
  process.env.DEMO_SEED_DIR ?? resolve(import.meta.dirname, "../../../.demo/seed");
export const localDeploymentFile = () =>
  process.env.LOCAL_DEPLOYMENT_FILE ??
  resolve(import.meta.dirname, "../../../deployments/local.json");
export const localRpcUrl = () => process.env.RPC_URL ?? "http://127.0.0.1:8545";
