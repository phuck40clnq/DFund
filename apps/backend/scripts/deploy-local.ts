import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, createWalletClient, http, keccak256, type Abi, type Hex } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { foundry } from "viem/chains";

const root = resolve(import.meta.dirname, "../../..");
// Overrides exist only to rehearse against a second, throwaway chain; `pnpm demo` never sets them.
const output = process.env.LOCAL_DEPLOYMENT_FILE ?? resolve(root, "deployments/local.json");
const transport = http(process.env.LOCAL_RPC_URL ?? "http://127.0.0.1:8545");
const publicClient = createPublicClient({ chain: foundry, transport });
const account = mnemonicToAccount("test test test test test test test test test test test junk");
const walletClient = createWalletClient({ account, chain: foundry, transport });
type Artifact = { abi: Abi; bytecode: { object: Hex } };
const artifact = (name: string) =>
  JSON.parse(
    readFileSync(resolve(root, `contracts/out/${name}.sol/${name}.json`), "utf8"),
  ) as Artifact;
const fallback = process.env.FALLBACK_MODE === "1";
const token = artifact("TreasuryTestUSD");
const factory = artifact("TreasuryFactory");
const sharedFactory = artifact("SharedFundFactory");
// Each factory's creation code embeds its fund's, so this hash changes when any contract changes.
const sourceHash = keccak256(
  `${token.bytecode.object}${factory.bytecode.object.slice(2)}${sharedFactory.bytecode.object.slice(2)}` as Hex,
);
if (existsSync(output)) {
  const previous = JSON.parse(readFileSync(output, "utf8")) as {
    factoryAddress: `0x${string}`;
    sharedFactoryAddress?: `0x${string}` | null;
    sourceHash?: Hex;
  };
  const code = await publicClient.getCode({ address: previous.factoryAddress });
  if (!code || code === "0x")
    throw new Error(
      "Local deployment and Anvil state do not match. Run pnpm demo:reset, then pnpm demo.",
    );
  if (previous.sourceHash === sourceHash) {
    console.log(
      `Using existing factories: ${previous.factoryAddress}, ${previous.sharedFactoryAddress ?? "no SharedFundFactory"}`,
    );
    process.exit(0);
  }
  // The chain and the database are always renewed together (plan-1112 O5), so never deploy beside old data.
  console.error("Contracts changed. Back up .demo/, run pnpm demo:reset, then pnpm demo.");
  process.exit(1);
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
let sharedFactoryAddress: `0x${string}` | null = null;
let sharedFactoryHash: Hex | null = null;
try {
  const hash = await walletClient.deployContract({
    abi: sharedFactory.abi,
    bytecode: sharedFactory.bytecode.object,
    args: [tokenReceipt.contractAddress],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (!receipt.contractAddress || receipt.status !== "success") throw new Error("reverted");
  sharedFactoryAddress = receipt.contractAddress;
  sharedFactoryHash = hash;
} catch (error) {
  if (!fallback) {
    console.error("SharedFundFactory deployment failed. Fix it, or rerun with FALLBACK_MODE=1");
    throw error;
  }
  console.warn("SharedFundFactory deployment failed; continuing with the old contracts only.");
}
mkdirSync(resolve(root, "deployments"), { recursive: true });
writeFileSync(
  output,
  JSON.stringify(
    {
      chainId: foundry.id,
      tokenAddress: tokenReceipt.contractAddress,
      factoryAddress: factoryReceipt.contractAddress,
      sharedFactoryAddress,
      sourceHash,
      tokenHash,
      factoryHash,
      sharedFactoryHash,
    },
    null,
    2,
  ) + "\n",
);
console.log(`Local TestUSD: ${tokenReceipt.contractAddress}`);
console.log(`Local FundFactory: ${factoryReceipt.contractAddress}`);
console.log(`Local SharedFundFactory: ${sharedFactoryAddress ?? "not deployed (fallback mode)"}`);
