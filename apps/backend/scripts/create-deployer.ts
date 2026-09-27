import { writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const target = resolve(import.meta.dirname, "../../../.env.deployer");
if (existsSync(target))
  throw new Error(".env.deployer already exists; refusing to replace the deployer wallet");
const privateKey = generatePrivateKey();
const address = privateKeyToAccount(privateKey).address;
writeFileSync(target, `DEPLOYER_PRIVATE_KEY=${privateKey}\nDEPLOYER_ADDRESS=${address}\n`, {
  mode: 0o600,
  flag: "wx",
});
console.log(`Created local Base Sepolia deployer: ${address}`);
console.log("The private key was saved only in the Git-ignored .env.deployer file.");
