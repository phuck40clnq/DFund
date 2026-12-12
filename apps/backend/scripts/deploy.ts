import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createPublicClient, createWalletClient, http, type Address } from "viem";
import { baseSepolia } from "viem/chains";
import {
  DEPLOY_GAS_BUDGET,
  chainProblem,
  checkDeploymentNetwork,
  deploymentAccount,
  loadDeploymentEnv,
  runCli,
} from "./deploy-config.js";
import {
  checkRoles,
  deployAll,
  explorerAddress,
  readArtifacts,
  readManifest,
  writeManifest,
} from "./base-sepolia.js";

// B1: tUSD + TreasuryFactory + SharedFundFactory + one sample fund on Base Sepolia (infra/README.md).
runCli(async () => {
  const root = resolve(import.meta.dirname, "../../..");
  loadDeploymentEnv(root);
  const output = resolve(root, process.env.DEPLOYMENT_FILE ?? "deployments/base-sepolia.json");
  const account = deploymentAccount(process.env.DEPLOYER_PRIVATE_KEY, "DEPLOYER_PRIVATE_KEY");
  const { faucet, member } = checkRoles(
    account.address,
    process.env.FAUCET_ADDRESS,
    process.env.SAMPLE_FUND_MEMBER,
  );
  const artifacts = readArtifacts(root);
  const transport = http(process.env.DEPLOY_RPC_URL ?? "https://sepolia.base.org", {
    timeout: 30_000,
    retryCount: 2,
  });
  const publicClient = createPublicClient({ chain: baseSepolia, transport });
  const walletClient = createWalletClient({ chain: baseSepolia, transport, account });
  const problem = chainProblem(await publicClient.getChainId());
  if (problem) throw new Error(problem);
  const gasPrice = await publicClient.getGasPrice();
  await checkDeploymentNetwork(publicClient, account.address, DEPLOY_GAS_BUDGET * gasPrice * 2n);
  const previous = readManifest(output);
  mkdirSync(dirname(output), { recursive: true });
  const manifest = await deployAll({
    clients: {
      account: account.address,
      getChainId: () => publicClient.getChainId(),
      getCode: (input) => publicClient.getCode(input),
      readContract: (input) => publicClient.readContract(input),
      waitForTransactionReceipt: (input) =>
        publicClient.waitForTransactionReceipt({ ...input, timeout: 180_000 }),
      deployContract: (input) => walletClient.deployContract(input),
      writeContract: (input) => walletClient.writeContract(input),
    },
    artifacts,
    faucet,
    member,
    previous,
    save: (next) => writeManifest(output, next),
    log: (message) => console.log(message),
  });
  console.log(`\nSaved ${output}`);
  for (const [label, address] of [
    ["Test token (tUSD)", manifest.tokenAddress],
    ["Old club factory (FACTORY_ADDRESS)", manifest.factoryAddress],
    ["SharedFundFactory (SHARED_FACTORY_ADDRESS)", manifest.sharedFactoryAddress],
    ["Sample fund", manifest.sampleFund?.address],
  ] as const)
    console.log(`${label}: ${explorerAddress(address as Address).replace("#code", "")}`);
  console.log("Next: verify the source on Basescan with scripts/verify-contracts.ts.");
});
