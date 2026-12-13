import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { checkPublicDeployment } from "./public-check.js";

const origin = process.argv[2];
const recordFile = resolve(import.meta.dirname, "../../../deployments/base-sepolia.json");
let factory = process.argv[3];
if (!factory && existsSync(recordFile)) {
  const record = JSON.parse(readFileSync(recordFile, "utf8"));
  if (record.chainId === 84532) factory = record.sharedFactoryAddress;
}
if (!origin || !factory) {
  console.error("Usage: verify-public <https://your-host> [expected factory address]");
  console.error(
    "Factory defaults to sharedFactoryAddress in deployments/base-sepolia.json. Sends GET requests only.",
  );
  process.exitCode = 1;
} else {
  try {
    for (const result of await checkPublicDeployment(origin, factory)) console.log(`OK ${result}`);
    console.log(
      "Read-only hosting checks passed. Browser and on-chain workflow checks remain required.",
    );
  } catch {
    console.error(
      "Public checks failed. Verify the origin, expected factory, host logs and network access.",
    );
    process.exitCode = 1;
  }
}
