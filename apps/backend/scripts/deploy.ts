import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, createWalletClient, http, type Abi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";

const root = resolve(import.meta.dirname, "../../..");
const walletFile = resolve(root, ".env.deployer");
const output = resolve(root, "deployments/base-sepolia.json");
if (!existsSync(walletFile)) throw new Error("Run scripts/create-deployer.ts first");
if (existsSync(output))
  throw new Error("Deployment record already exists; refusing to redeploy automatically");
process.loadEnvFile(walletFile);
const privateKey = process.env.DEPLOYER_PRIVATE_KEY;
if (!privateKey || !/^0x[0-9a-fA-F]{64}$/.test(privateKey))
  throw new Error("Invalid deployer private key");
const account = privateKeyToAccount(privateKey as Hex);
const rpc = process.env.RPC_URL ?? "https://sepolia.base.org";
const transport = http(rpc);
const publicClient = createPublicClient({ chain: baseSepolia, transport });
const walletClient = createWalletClient({ chain: baseSepolia, transport, account });
const balance = await publicClient.getBalance({ address: account.address });
if (balance === 0n)
  throw new Error(`Deployer ${account.address} needs Base Sepolia test ETH from a faucet`);

type Artifact = { abi: Abi; bytecode: { object: Hex } };
const artifact = (name: string) =>
  JSON.parse(
    readFileSync(resolve(root, `contracts/out/${name}.sol/${name}.json`), "utf8"),
  ) as Artifact;
const tokenArtifact = artifact("TestUSD");
const factoryArtifact = artifact("FundFactory");

const tokenHash = await walletClient.deployContract({
  abi: tokenArtifact.abi,
  bytecode: tokenArtifact.bytecode.object,
});
const tokenReceipt = await publicClient.waitForTransactionReceipt({ hash: tokenHash });
if (tokenReceipt.status !== "success" || !tokenReceipt.contractAddress)
  throw new Error("TestUSD deployment failed");
const tokenAddress = tokenReceipt.contractAddress;
console.log(`TestUSD deployed: ${tokenAddress}`);

const factoryHash = await walletClient.deployContract({
  abi: factoryArtifact.abi,
  bytecode: factoryArtifact.bytecode.object,
  args: [tokenAddress],
});
const factoryReceipt = await publicClient.waitForTransactionReceipt({ hash: factoryHash });
if (factoryReceipt.status !== "success" || !factoryReceipt.contractAddress)
  throw new Error("FundFactory deployment failed");

mkdirSync(resolve(root, "deployments"), { recursive: true });
writeFileSync(
  output,
  JSON.stringify(
    {
      chainId: baseSepolia.id,
      deployer: account.address,
      tokenAddress,
      factoryAddress: factoryReceipt.contractAddress,
      tokenHash,
      factoryHash,
    },
    null,
    2,
  ) + "\n",
  { flag: "wx" },
);
console.log(`FundFactory deployed: ${factoryReceipt.contractAddress}`);
console.log(`Addresses saved in ${output}`);
