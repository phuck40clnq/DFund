import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, createWalletClient, http, type Abi, type Hex } from "viem";
import { baseSepolia } from "viem/chains";
import { checkDeploymentNetwork, deploymentAccount, loadDeploymentEnv } from "./deploy-config.js";

const root = resolve(import.meta.dirname, "../../..");
const walletFile = resolve(root, ".env.deployer");
const output = resolve(root, "deployments/base-sepolia.json");
if (!existsSync(walletFile) && !process.env.DEPLOYER_PRIVATE_KEY)
  throw new Error("Run scripts/create-deployer.ts first or supply DEPLOYER_PRIVATE_KEY");
if (existsSync(output))
  throw new Error("Deployment record already exists; refusing to redeploy automatically");
loadDeploymentEnv(root);
const account = deploymentAccount(process.env.DEPLOYER_PRIVATE_KEY, "DEPLOYER_PRIVATE_KEY");
const issuer = process.env.RELAYER_PRIVATE_KEY
  ? deploymentAccount(process.env.RELAYER_PRIVATE_KEY, "RELAYER_PRIVATE_KEY")
  : account;
const rpc = process.env.RPC_URL ?? "https://sepolia.base.org";
const transport = http(rpc, { timeout: 15_000, retryCount: 0 });
const publicClient = createPublicClient({ chain: baseSepolia, transport });
const walletClient = createWalletClient({ chain: baseSepolia, transport, account });
await checkDeploymentNetwork(publicClient, account.address);

type Artifact = { abi: Abi; bytecode: { object: Hex } };
const artifact = (name: string) =>
  JSON.parse(
    readFileSync(resolve(root, `contracts/out/${name}.sol/${name}.json`), "utf8"),
  ) as Artifact;
const tokenArtifact = artifact("TreasuryTestUSD");
const factoryArtifact = artifact("TreasuryFactory");

const tokenHash = await walletClient.deployContract({
  abi: tokenArtifact.abi,
  bytecode: tokenArtifact.bytecode.object,
  args: [issuer.address],
});
const tokenReceipt = await publicClient.waitForTransactionReceipt({ hash: tokenHash });
if (tokenReceipt.status !== "success" || !tokenReceipt.contractAddress)
  throw new Error("TreasuryTestUSD deployment failed");
const tokenAddress = tokenReceipt.contractAddress;
console.log(`TreasuryTestUSD deployed: ${tokenAddress}`);
console.log(`Test-token issuer: ${issuer.address}`);

const factoryHash = await walletClient.deployContract({
  abi: factoryArtifact.abi,
  bytecode: factoryArtifact.bytecode.object,
  args: [tokenAddress],
});
const factoryReceipt = await publicClient.waitForTransactionReceipt({ hash: factoryHash });
if (factoryReceipt.status !== "success" || !factoryReceipt.contractAddress)
  throw new Error("TreasuryFactory deployment failed");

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
console.log(`TreasuryFactory deployed: ${factoryReceipt.contractAddress}`);
console.log(`Addresses saved in ${output}`);
