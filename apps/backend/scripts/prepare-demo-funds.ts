import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  demoCommonPool,
  demoFundPlan,
  seedDirectory,
  validateDemoFundPlan,
  validateSeedManifest,
  type DemoSeedManifest,
} from "../src/demoSeedPlan.js";

// plan-1112 S5, 08-demo.md §2 step 5. Usage: pnpm demo:funds [member username, default demo_a]
// Run it after A has created QD1 (friends) and QD2 (charity) in the app, then restart `pnpm demo`:
// it creates the funds before the server starts (apply-demo-funds.ts), never inside the server (R-74).
const member = process.argv[2] ?? "demo_a";
if (!/^[A-Za-z0-9_]{3,30}$/.test(member)) throw new Error("Give the member's username");
const directory = seedDirectory();
const file = resolve(directory, "manifest.json");
if (!existsSync(file)) throw new Error("Prepare the demo dataset first (pnpm demo:seed)");
const manifest = JSON.parse(readFileSync(file, "utf8")) as DemoSeedManifest;
validateSeedManifest(manifest);
const plan = demoFundPlan();
validateDemoFundPlan(plan);
writeFileSync(resolve(directory, "funds-request.json"), JSON.stringify({ member }) + "\n", {
  mode: 0o600,
});
const name = (index: number) => manifest.accounts[index]?.username ?? "?";
console.log(
  `Demo funds will be added for ${member} when pnpm demo next starts, before the server starts:`,
);
for (const target of plan.existing)
  console.log(
    `- ${target.key}: ${target.donations.length} donations, ${target.donations.reduce((t, d) => t + d.amount, 0)} tUSD, to ${member}'s newest ${target.theme} fund`,
  );
for (const fund of plan.created)
  console.log(
    `- ${fund.key}: create "${fund.name}" (${fund.theme}); common pool ${demoCommonPool(fund)} tUSD; ${fund.spends.length} executed payments`,
  );
console.log(`QD1's 900 payment goes to ${name(plan.qd1Recipient)}.`);
console.log(
  "Progress: .demo/seed/funds-status.json. The QD3 payments wait 2 minutes in real time.",
);
