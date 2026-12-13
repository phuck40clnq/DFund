import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { privateKeyToAccount } from "viem/accounts";
import type { Hex } from "viem";
import { validateSeedManifest, type DemoSeedManifest } from "../src/demoSeedPlan.js";
import { unlockWallet } from "../src/passwords.js";

const manifest = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../../.demo/seed/manifest.json"), "utf8"),
) as DemoSeedManifest;
validateSeedManifest(manifest);
for (const account of manifest.accounts) {
  const key = (await unlockWallet(account.password, account)) as Hex;
  if (privateKeyToAccount(key).address.toLowerCase() !== account.address)
    throw new Error(`Demo wallet verification failed for account ${account.index + 1}`);
}
console.log("Verified all 100 passwords unlock their matching encrypted demo wallets.");
console.log(
  "Six fund scenarios validated. This offline check does not claim database/chain import.",
);
