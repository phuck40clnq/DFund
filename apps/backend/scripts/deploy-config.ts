import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { privateKeyToAccount } from "viem/accounts";
import { formatEther, type Address, type Hex } from "viem";

export const BASE_SEPOLIA_ID = 84532;
const MAINNETS: Record<number, string> = { 1: "Ethereum mainnet", 8453: "Base mainnet" };
/** A Base Sepolia fork rehearsal used 12.72M gas for the three contracts and the sample fund. */
export const DEPLOY_GAS_BUDGET = 15_000_000n;

export function loadDeploymentEnv(
  root: string,
  env = process.env,
  files = ["apps/backend/.env", ".env.deployer"],
) {
  for (const name of files) {
    const file = resolve(root, name);
    if (!existsSync(file)) continue;
    for (const [key, value] of Object.entries(parseEnv(readFileSync(file, "utf8")))) {
      if (env[key] === undefined) env[key] = value;
    }
  }
}

export function deploymentAccount(key: string | undefined, label: string) {
  try {
    if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error();
    return privateKeyToAccount(key as Hex);
  } catch {
    throw new Error(`${label} must be a valid private key`);
  }
}

/** Runs a script and prints only the reason when it stops, never a stack with key material nearby. */
export function runCli(main: () => Promise<void>) {
  main().catch((error: unknown) => {
    console.error(`STOPPED: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}

/** Refuses every chain but Base Sepolia, with a plain message for mainnets. */
export function chainProblem(chainId: number): string | null {
  if (chainId === BASE_SEPOLIA_ID) return null;
  const mainnet = MAINNETS[chainId];
  return mainnet
    ? `RPC points to ${mainnet} (${chainId}). DFund deploys only to Base Sepolia (84532), never to mainnet; nothing was sent`
    : `RPC must point to Base Sepolia (84532), not chain ${chainId}; nothing was sent`;
}

export async function checkDeploymentNetwork(
  client: {
    getChainId(): Promise<number>;
    getBalance(input: { address: Address }): Promise<bigint>;
  },
  address: Address,
  minimum = 1n,
) {
  const problem = chainProblem(await client.getChainId());
  if (problem) throw new Error(problem);
  const balance = await client.getBalance({ address });
  if (balance < minimum)
    throw new Error(
      `Deployer ${address} needs Base Sepolia test ETH from a faucet: has ${formatEther(balance)}, needs ${formatEther(minimum)}`,
    );
}
