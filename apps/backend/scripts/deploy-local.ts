import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, createWalletClient, http, keccak256, type Abi, type Hex } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { foundry } from "viem/chains";

const root = resolve(import.meta.dirname, "../../..");
const output = resolve(root, "deployments/local.json");
const transport = http("http://127.0.0.1:8545");
const publicClient = createPublicClient({ chain: foundry, transport });
const account = mnemonicToAccount("test test test test test test test test test test test junk");
const walletClient = createWalletClient({ account, chain: foundry, transport });
type Artifact = { abi: Abi; bytecode: { object: Hex } };
const artifact = (name: string) =>
  JSON.parse(
    readFileSync(resolve(root, `contracts/out/${name}.sol/${name}.json`), "utf8"),
  ) as Artifact;
const token = artifact("TreasuryTestUSD");
const factory = artifact("TreasuryFactory");
// The factory's creation code embeds CommunityFund's, so this hash changes with either contract.
const sourceHash = keccak256(`${token.bytecode.object}${factory.bytecode.object.slice(2)}` as Hex);
if (existsSync(output)) {
  const previous = JSON.parse(readFileSync(output, "utf8")) as {
    factoryAddress: `0x${string}`;
    sourceHash?: Hex;
  };
  const code = await publicClient.getCode({ address: previous.factoryAddress });
  if (!code || code === "0x")
    throw new Error(
      "Local deployment and Anvil state do not match. Run pnpm demo:reset, then pnpm demo.",
    );
  if (previous.sourceHash === sourceHash) {
    console.log(`Using existing treasury factory: ${previous.factoryAddress}`);
    process.exit(0);
  }
  console.log("Deploying a new treasury factory. Existing funds and balances are preserved.");
}
const tokenHash = await walletClient.deployContract({
  abi: token.abi,
  bytecode: token.bytecode.object,
  args: [
    mnemonicToAccount("test test test test test test test test test test test junk", {
      addressIndex: 9,
    }).address,
  ],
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
      sourceHash,
      tokenHash,
      factoryHash,
    },
    null,
    2,
  ) + "\n",
);
console.log(`Local TestUSD: ${tokenReceipt.contractAddress}`);
console.log(`Local FundFactory: ${factoryReceipt.contractAddress}`);
