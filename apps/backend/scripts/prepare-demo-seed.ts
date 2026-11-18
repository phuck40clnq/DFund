import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { protectWallet } from "../src/passwords.js";
import {
  fundSpecs,
  totalSeedDonations,
  validateSeedManifest,
  type DemoSeedManifest,
} from "../src/demoSeedPlan.js";
import { writeSeedAccounts } from "../src/demoSeedExport.js";

const directory = resolve(import.meta.dirname, "../../../.demo/seed");
mkdirSync(directory, { recursive: true });
const file = resolve(directory, "manifest.json");
let manifest: DemoSeedManifest;
if (existsSync(file)) {
  manifest = JSON.parse(readFileSync(file, "utf8"));
  validateSeedManifest(manifest);
  console.log("Reusing the existing seed batch; no new passwords were generated.");
} else {
  manifest = {
    version: 1,
    batchId: randomUUID(),
    createdAt: new Date().toISOString(),
    accounts: [],
    funds: [],
  };
  for (let index = 0; index < 100; index++) {
    const key = generatePrivateKey();
    const address = privateKeyToAccount(key).address.toLowerCase();
    const password = randomBytes(12).toString("base64url");
    manifest.accounts.push({
      index,
      username: `demo26_${String(index + 1).padStart(3, "0")}`,
      password,
      address,
      ...(await protectWallet(password, key, address)),
    });
    if ((index + 1) % 20 === 0) console.log(`Prepared ${index + 1}/100 encrypted demo wallets`);
  }
  manifest.funds = fundSpecs().map((spec) => ({
    id: randomUUID(),
    organizationId: randomUUID(),
    name: `[Demo] ${spec.name}`,
    members: spec.members,
    approvers: spec.approvers,
    donations: spec.amounts.map((amount, account) => ({ account, amount })),
  }));
  validateSeedManifest(manifest);
  writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n", { flag: "wx", mode: 0o600 });
}
writeSeedAccounts(directory, manifest);
const summary = [
  "# DFund demo dataset",
  "",
  "Status: PREPARED. Import runs on the next local server startup.",
  "Passwords belong to synthetic demo accounts only. Each account has a separate password and encrypted wallet.",
  "",
  "| Fund | Community members | Approvers | Contributors | Transactions | Planned contribution (tUSD) |",
  "| --- | ---: | ---: | ---: | ---: | ---: |",
  ...manifest.funds.map(
    (f) =>
      `| ${f.name} | ${f.members} | ${f.approvers} | ${new Set(f.donations.map((d) => d.account)).size} | ${f.donations.length} | ${totalSeedDonations(f.donations).toFixed(2)} |`,
  ),
  "",
  "100 accounts: demo26_001 through demo26_100. demo26_001 is an admin/approver in all six organizations.",
  `Accounts after ${Math.max(...manifest.funds.map((f) => f.members))} have no organization or fund membership. Other members may participate without donating.`,
  "An organization member does not automatically receive an on-chain approval vote. Contributions vary by donor.",
  "",
  "Start share.cmd. The local backend imports this batch in the background and logs progress. Watch .demo/seed/status.json for completion.",
  "Repeated restarts resume the same batch. Existing accounts and funds are never reset. Username conflicts stop import instead of overwriting accounts.",
  "All contributions are actual local Anvil transactions in test tokens; this is not a public-network deployment.",
  "",
];
writeFileSync(resolve(directory, "DFund_demo_dataset.md"), summary.join("\n"));
writeFileSync(
  resolve(directory, "request.json"),
  JSON.stringify({ batchId: manifest.batchId }) + "\n",
  { mode: 0o600 },
);
console.log("Prepared 100 accounts and six funds. Credentials: .demo/seed/DFund_demo_accounts.csv");
console.log(
  "Application import is pending the next local backend startup; no database or chain reset was performed.",
);
