import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { resolve } from "node:path";
import { addVariedSeedActivity } from "../src/demoSeedRevision.js";
import { totalSeedDonations, type DemoSeedManifest } from "../src/demoSeedPlan.js";
import { writeSeedAccounts } from "../src/demoSeedExport.js";

const directory = resolve(import.meta.dirname, "../../../.demo/seed");
const file = resolve(directory, "manifest.json");
const request = resolve(directory, "request.json");
const original = readFileSync(file, "utf8");
const current = JSON.parse(original) as DemoSeedManifest;
const upgraded = addVariedSeedActivity(current);
if (current.creditBatches?.some((batch) => batch.id === "activity-v2")) {
  console.log(
    "Varied activity is already prepared; no transactions or passwords were added twice.",
  );
} else {
  if (existsSync(request))
    throw new Error("Wait for the current import to finish before extending it");
  const status = JSON.parse(readFileSync(resolve(directory, "status.json"), "utf8"));
  if (status.stage !== "complete" || status.batchId !== current.batchId)
    throw new Error("The original batch must complete first");
  const backup = resolve(directory, "manifest.before-activity-v2.json");
  if (!existsSync(backup)) writeFileSync(backup, original, { mode: 0o600, flag: "wx" });
  const next = resolve(directory, "manifest.next.json");
  writeFileSync(next, JSON.stringify(upgraded, null, 2) + "\n", { mode: 0o600 });
  renameSync(next, file);
  writeFileSync(
    request,
    JSON.stringify({ batchId: upgraded.batchId, activity: "activity-v2" }) + "\n",
    { mode: 0o600 },
  );
}
const summary = upgraded.funds.map((fund) => ({
  name: fund.name,
  members: fund.members,
  contributors: new Set(fund.donations.map((d) => d.account)).size,
  transactions: fund.donations.length,
  contribution: totalSeedDonations(fund.donations),
}));
writeSeedAccounts(directory, upgraded);
const progressFile = resolve(directory, "status.json");
const previous = JSON.parse(readFileSync(progressFile, "utf8"));
if (
  existsSync(request) &&
  previous.stage === "complete" &&
  previous.donations < summary.reduce((sum, fund) => sum + fund.transactions, 0)
) {
  const backup = resolve(directory, "status.before-activity-v2.json");
  if (!existsSync(backup))
    writeFileSync(backup, JSON.stringify(previous, null, 2) + "\n", { flag: "wx" });
  writeFileSync(
    progressFile,
    JSON.stringify(
      {
        stage: "queued",
        batchId: upgraded.batchId,
        activity: "activity-v2",
        updatedAt: new Date().toISOString(),
        previousDonations: previous.donations,
        targetDonations: summary.reduce((sum, fund) => sum + fund.transactions, 0),
      },
      null,
      2,
    ) + "\n",
  );
}
writeFileSync(
  resolve(directory, "activity-v2-summary.json"),
  JSON.stringify({ status: "prepared", funds: summary }, null, 2) + "\n",
);
writeFileSync(
  resolve(directory, "DFund_demo_dataset.md"),
  [
    "# DFund demo dataset — additional activity",
    "",
    "Status: additional activity prepared for the next local backend startup. Existing 201 transactions remain intact.",
    "",
    "100 accounts and all existing fund addresses/passwords are preserved. Seven accounts remain outside all communities.",
    "",
    "| Fund | Members | Unique contributors | Contribution transactions | Planned total tUSD |",
    "| --- | ---: | ---: | ---: | ---: |",
    ...summary.map(
      (fund) =>
        `| ${fund.name} | ${fund.members} | ${fund.contributors} | ${fund.transactions} | ${fund.contribution.toFixed(2)} |`,
    ),
    "",
    "Restart share.cmd and wait for Demo dataset: complete. View .demo/seed/status.json for the actual current import state.",
    "Every added payment has a distinct operation ID; existing signatures and transaction hashes are reused on retry.",
    "",
  ].join("\n"),
);
console.log(JSON.stringify(summary, null, 2));
console.log(
  "Accounts, passwords, fund addresses and previous transactions are preserved. Restart share.cmd to apply the additional activity.",
);
