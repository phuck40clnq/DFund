import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { privateKeyToAccount } from "viem/accounts";
import type { Address, Hex } from "viem";

export function loadDeploymentEnv(root: string, env = process.env) {
  for (const name of ["apps/backend/.env", ".env.deployer"]) {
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

export async function checkDeploymentNetwork(
  client: {
    getChainId(): Promise<number>;
    getBalance(input: { address: Address }): Promise<bigint>;
  },
  address: Address,
) {
  if ((await client.getChainId()) !== 84532)
    throw new Error("RPC must point to Base Sepolia (84532); no deployment was sent");
  if ((await client.getBalance({ address })) === 0n)
    throw new Error(`Deployer ${address} needs Base Sepolia test ETH from a faucet`);
}
