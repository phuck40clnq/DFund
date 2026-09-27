import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, createWalletClient, http, type Abi, type Hex } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { foundry } from "viem/chains";

const root = resolve(import.meta.dirname, "../../..");
const output = resolve(root, "deployments/local.json");
const transport = http("http://127.0.0.1:8545");
const publicClient = createPublicClient({ chain: foundry, transport });
const account = mnemonicToAccount("test test test test test test test test test test test junk");
const walletClient = createWalletClient({ account, chain: foundry, transport });
if (existsSync(output)) {
  const previous = JSON.parse(readFileSync(output, "utf8")) as { factoryAddress: `0x${string}` };
  const code = await publicClient.getCode({ address: previous.factoryAddress });
  if (code && code !== "0x") {
    console.log(`Using existing local FundFactory: ${previous.factoryAddress}`);
    process.exit(0);
  }
  throw new Error(
    "Local deployment and Anvil state do not match. Restore .demo/anvil-state.json or reset the local demo data.",
  );
}
type Artifact = { abi: Abi; bytecode: { object: Hex } };
const artifact = (name: string) =>
  JSON.parse(
    readFileSync(resolve(root, `contracts/out/${name}.sol/${name}.json`), "utf8"),
  ) as Artifact;
const token = artifact("TestUSD");
const factory = artifact("FundFactory");
const tokenHash = await walletClient.deployContract({
  abi: token.abi,
  bytecode: token.bytecode.object,
});
const tokenReceipt = await publicClient.waitForTransactionReceipt({ hash: tokenHash });
if (!tokenReceipt.contractAddress || tokenReceipt.status !== "success")
  throw new Error("Local TestUSD deployment failed");
const factoryHash = await walletClient.deployContract({
  abi: factory.abi,
  bytecode: factory.bytecode.object,
  args: [tokenReceipt.contractAddress],
});
const factoryReceipt = await publicClient.waitForTransactionReceipt({ hash: factoryHash });
if (!factoryReceipt.contractAddress || factoryReceipt.status !== "success")
  throw new Error("Local FundFactory deployment failed");
mkdirSync(resolve(root, "deployments"), { recursive: true });
writeFileSync(
  output,
  JSON.stringify(
    {
      chainId: foundry.id,
      tokenAddress: tokenReceipt.contractAddress,
      factoryAddress: factoryReceipt.contractAddress,
      tokenHash,
      factoryHash,
    },
    null,
    2,
  ) + "\n",
);
console.log(`Local TestUSD: ${tokenReceipt.contractAddress}`);
console.log(`Local FundFactory: ${factoryReceipt.contractAddress}`);
