import { formatEther, isAddress, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { DEPLOY_GAS_BUDGET, chainProblem } from "./deploy-config.js";
import { manifestProblems, type Manifest } from "./base-sepolia.js";
import { gasDripConfig } from "../src/testGasConfig.js";
import { proxySecret } from "../src/proxyGate.js";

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

/** Before hosting: what the public server needs (ADR-014). Never prints a key's value. */
export function serverChecks(
  env: Env,
  context: { nodeMajor: number; manifest: Manifest | null },
): Check[] {
  const manifest = context.manifest;
  const problems = manifestProblems(manifest);
  const url = (value: string | undefined) => (value && URL.canParse(value) ? new URL(value) : null);
  const database = url(env.DATABASE_URL);
  const origin = url(env.WEB_ORIGIN);
  const faucet = addressOfKey(env.FAUCET_PRIVATE_KEY);
  let proxied = false;
  try {
    proxied = proxySecret(env) !== null;
  } catch {
    /* reported below */
  }
  let limits = "";
  try {
    const { amount, dailyCap } = gasDripConfig(env);
    limits = `${formatEther(amount)} ETH once per account, at most ${dailyCap} accounts a day`;
  } catch {
    /* reported below */
  }
  return [
    { label: "Node", ok: context.nodeMajor >= 24, detail: "Node 24 or newer" },
    {
      label: "Database",
      ok:
        database !== null &&
        ["postgres:", "postgresql:"].includes(database.protocol) &&
        !["localhost", "127.0.0.1", "[::1]"].includes(database.hostname) &&
        Boolean(database.searchParams.get("sslmode")),
      detail: "remote PostgreSQL URL with sslmode (Supabase session pooler, port 5432)",
    },
    {
      label: "Deployment record",
      ok: problems.length === 0,
      detail: problems.length ? problems.join("; ") : "complete Base Sepolia record",
    },
    {
      label: "Factories",
      ok:
        problems.length === 0 &&
        same(env.FACTORY_ADDRESS, manifest?.factoryAddress) &&
        same(env.SHARED_FACTORY_ADDRESS, manifest?.sharedFactoryAddress),
      detail: "FACTORY_ADDRESS and SHARED_FACTORY_ADDRESS must equal the record",
    },
    {
      label: "Faucet key",
      ok: faucet !== null && same(faucet, manifest?.faucet),
      detail: faucet
        ? "FAUCET_PRIVATE_KEY must belong to the record's faucet (the tUSD issuer)"
        : "FAUCET_PRIVATE_KEY missing or invalid",
    },
    {
      label: "Deployer key stays off the server",
      ok: !env.DEPLOYER_PRIVATE_KEY && !same(faucet, manifest?.deployer),
      detail: "no DEPLOYER_PRIVATE_KEY on the server; the faucet is a separate wallet",
    },
    {
      label: "Relayer off",
      ok: !env.RELAYER_PRIVATE_KEY,
      detail: "RELAYER_PRIVATE_KEY must be unset: no vote relay hot key on public (ADR-014 #6)",
    },
    {
      label: "Demo modes off",
      ok: env.DEMO_LOCAL !== "1" && env.DEMO_SHARE !== "1" && env.FALLBACK_MODE !== "1",
      detail: "DEMO_LOCAL, DEMO_SHARE and FALLBACK_MODE must not be 1 (ADR-014 #7)",
    },
    {
      label: "Web origin",
      ok:
        origin !== null &&
        origin.protocol === "https:" &&
        origin.pathname === "/" &&
        !origin.search,
      detail: "WEB_ORIGIN = the https Cloudflare Pages address, no path",
    },
    {
      label: "Proxy secret",
      ok: proxied,
      detail:
        "NODE_ENV=production, no SERVE_WEB, PROXY_SECRET = 32+ letters, digits, - or _ (same as Cloudflare)",
    },
    {
      label: "Faucet limits",
      ok: limits !== "",
      detail: limits || "FAUCET_DRIP_WEI or FAUCET_DAILY_CAP is out of range",
    },
  ];
}

const issuerAbi = [
  {
    type: "function",
    name: "issuer",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
] as const;

/** Live checks before hosting. On a wrong chain nothing else is read. */
export async function serverRpcChecks(
  client: {
    getChainId(): Promise<number>;
    getBalance(input: { address: Address }): Promise<bigint>;
    getCode(input: { address: Address }): Promise<Hex | undefined>;
    readContract(input: {
      address: Address;
      abi: typeof issuerAbi;
      functionName: "issuer";
    }): Promise<Address>;
  },
  env: Env,
  manifest: Manifest | null,
): Promise<Check[]> {
  const problem = chainProblem(await client.getChainId());
  if (problem) return [{ label: "RPC network", ok: false, detail: problem }];
  const checks: Check[] = [{ label: "RPC network", ok: true, detail: "Base Sepolia (84532)" }];
  if (!manifest || manifestProblems(manifest).length) return checks;
  for (const [label, address] of [
    ["Token code", manifest.tokenAddress],
    ["Old factory code", manifest.factoryAddress],
    ["SharedFundFactory code", manifest.sharedFactoryAddress],
  ] as const)
    checks.push({
      label,
      ok: ((await client.getCode({ address: address as Address })) ?? "0x") !== "0x",
      detail: `${address} has contract code`,
    });
  const issuer = await client.readContract({
    address: manifest.tokenAddress as Address,
    abi: issuerAbi,
    functionName: "issuer",
  });
  const faucet = addressOfKey(env.FAUCET_PRIVATE_KEY);
  checks.push({
    label: "Token issuer",
    ok: same(issuer, faucet),
    detail: "the faucet key must be the tUSD issuer on chain",
  });
  if (faucet) {
    const { amount, dailyCap } = gasDripConfig(env);
    const have = await client.getBalance({ address: faucet });
    checks.push({
      label: "Faucet balance",
      ok: have >= amount * 10n,
      detail: `has ${formatEther(have)} ETH; a full day of drips uses ${formatEther(amount * BigInt(dailyCap))} ETH`,
    });
  }
  return checks;
}
