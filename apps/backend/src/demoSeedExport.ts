import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { totalSeedDonations, type DemoSeedManifest } from "./demoSeedPlan.js";

export function writeSeedAccounts(directory: string, manifest: DemoSeedManifest) {
  const csv = (value: unknown) => `"${String(value).replaceAll('"', '""')}"`;
  const rows = manifest.accounts.map((account) => {
    const roles = manifest.funds
      .filter((f) => account.index < f.members)
      .map(
        (f) =>
          `${f.name}: ${account.index === 0 ? "admin + approver" : account.index < f.approvers ? "approver" : "member"}`,
      );
    const donations = manifest.funds
      .flatMap((f) => f.donations)
      .filter((d) => d.account === account.index);
    return [
      account.username,
      account.password,
      account.address,
      roles.join("; ") || "No funds",
      totalSeedDonations(donations).toFixed(2),
      donations.length,
    ]
      .map(csv)
      .join(",");
  });
  writeFileSync(
    resolve(directory, "DFund_demo_accounts.csv"),
    "\ufeffUsername,Password,Wallet,Planned memberships and roles,Planned total contribution (tUSD),Planned contribution count\r\n" +
      rows.join("\r\n") +
      "\r\n",
    { mode: 0o600 },
  );
}
