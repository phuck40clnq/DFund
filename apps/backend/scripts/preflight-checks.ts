import { formatEther, isAddress, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { DEPLOY_GAS_BUDGET, chainProblem } from "./deploy-config.js";
import type { Manifest } from "./base-sepolia.js";

export type Check = { label: string; ok: boolean; detail: string };
type Env = Record<string, string | undefined>;
export const addressOfKey = (value: string | undefined): Address | null => {
  try {
    return value && /^0x[0-9a-fA-F]{64}$/.test(value)
      ? privateKeyToAccount(value as Hex).address
      : null;
  } catch {
    return null;
  }
};
export const same = (a: string | null | undefined, b: string | null | undefined) =>
  Boolean(a && b && a.toLowerCase() === b.toLowerCase());

/** Before B1: wallets, roles and build output. Never prints a key's value. */
export function deployChecks(
  env: Env,
  context: { nodeMajor: number; built: boolean; manifest: Manifest | null },
): Check[] {
  const deployer = addressOfKey(env.DEPLOYER_PRIVATE_KEY);
  const faucet = env.FAUCET_ADDRESS;
  const member = env.SAMPLE_FUND_MEMBER;
  return [
    { label: "Node", ok: context.nodeMajor >= 24, detail: "Node 24 or newer" },
    {
      label: "Deployer wallet",
      ok: deployer !== null,
      detail: deployer
        ? `DEPLOYER_PRIVATE_KEY is set (${deployer})`
        : "DEPLOYER_PRIVATE_KEY missing or invalid",
    },
    {
      label: "Faucet wallet",
      ok: Boolean(faucet && isAddress(faucet) && !same(faucet, deployer)),
      detail: "FAUCET_ADDRESS: the server test wallet's address, not the deployer",
    },
    {
      label: "Sample fund member",
      ok: Boolean(member && isAddress(member) && !same(member, deployer) && !same(member, faucet)),
      detail: "SAMPLE_FUND_MEMBER: a second address, not the deployer or the faucet",
    },
    { label: "Contracts built", ok: context.built, detail: "run forge build in contracts/" },
    {
      label: "Basescan key",
      ok: Boolean(env.ETHERSCAN_API_KEY),
      detail: "ETHERSCAN_API_KEY (Etherscan API V2) is needed for the verify step",
    },
    {
      label: "Deployment record",
      ok: context.manifest?.status !== "complete",
      detail: context.manifest
        ? `existing record is ${context.manifest.status}; a complete record is never redeployed`
        : "no record yet; deploy will create it",
    },
  ];
}

/** Live checks before B1. The chain id comes first; on a wrong chain nothing else is read. */
export async function deployRpcChecks(
  client: {
    getChainId(): Promise<number>;
    getBalance(input: { address: Address }): Promise<bigint>;
    getGasPrice(): Promise<bigint>;
  },
  env: Env,
): Promise<Check[]> {
  const problem = chainProblem(await client.getChainId());
  if (problem) return [{ label: "RPC network", ok: false, detail: problem }];
  const checks: Check[] = [{ label: "RPC network", ok: true, detail: "Base Sepolia (84532)" }];
  const deployer = addressOfKey(env.DEPLOYER_PRIVATE_KEY);
  if (deployer) {
    const need = DEPLOY_GAS_BUDGET * (await client.getGasPrice()) * 2n;
    const have = await client.getBalance({ address: deployer });
    checks.push({
      label: "Deployer gas",
      ok: have >= need,
      detail: `has ${formatEther(have)} ETH, needs at least ${formatEther(need)} ETH at today's gas price`,
    });
  }
  return checks;
}
