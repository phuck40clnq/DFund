import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  http,
  parseAbi,
  type Address,
} from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { foundry } from "viem/chains";

const root = resolve(import.meta.dirname, "../../..");
const deployment = JSON.parse(readFileSync(resolve(root, "deployments/local.json"), "utf8")) as {
  tokenAddress: Address;
  factoryAddress: Address;
};
const transport = http("http://127.0.0.1:8545");
const publicClient = createPublicClient({ chain: foundry, transport });
const accounts = [0, 1, 2].map((addressIndex) =>
  mnemonicToAccount("test test test test test test test test test test test junk", {
    addressIndex,
  }),
);
const walletClients = accounts.map((account) =>
  createWalletClient({ account, chain: foundry, transport }),
);
function accountAt(index: number) {
  const account = accounts[index];
  if (!account) throw new Error(`Missing demo account ${index}`);
  return account;
}
function walletAt(index: number) {
  const wallet = walletClients[index];
  if (!wallet) throw new Error(`Missing demo wallet ${index}`);
  return wallet;
}
const cookies: string[] = [];

async function api<T>(path: string, method = "GET", body?: unknown, member = 0): Promise<T> {
  const response = await fetch(`http://127.0.0.1:3001${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(cookies[member] ? { Cookie: cookies[member] } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = (await response.json()) as T & { error?: string };
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  if (cookie) cookies[member] = cookie;
  if (!response.ok) throw new Error(`${method} ${path}: ${data.error ?? response.status}`);
  return data;
}

async function send(
  member: number,
  to: Address,
  abi: ReturnType<typeof parseAbi>,
  functionName: string,
  args: readonly unknown[],
) {
  const hash = await walletAt(member).writeContract({ address: to, abi, functionName, args });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${functionName} reverted`);
  return receipt;
}

for (let i = 0; i < accounts.length; i++) {
  const { message } = await api<{ message: string }>(
    "/auth/challenge",
    "POST",
    { address: accountAt(i).address },
    i,
  );
  const signature = await accountAt(i).signMessage({ message });
  await api(
    "/auth/verify",
    "POST",
    { address: accountAt(i).address, signature, displayName: ["An", "Bình", "Chi"][i] },
    i,
  );
}
const name = `Quỹ demo ${Date.now()}`;
const { id } = await api<{ id: string }>("/drafts", "POST", {
  name,
  description: "Kiểm thử đầy đủ luồng demo cục bộ",
  votingDuration: 86400,
});
for (const i of [1, 2]) {
  const { inviteToken } = await api<{ inviteToken: string }>(`/drafts/${id}/invites`, "POST");
  await api(`/invites/${inviteToken}/accept`, "POST", undefined, i);
}
const factoryAbi = parseAbi([
  "function createFund(string,address[],uint256,uint256) returns (address)",
  "event FundCreated(address indexed fund,address indexed creator,string name)",
]);
const receipt = await send(0, deployment.factoryAddress, factoryAbi, "createFund", [
  name,
  accounts.map((account) => account.address),
  2n,
  86400n,
]);
const created = receipt.logs
  .map((log) => {
    try {
      return decodeEventLog({ abi: factoryAbi, data: log.data, topics: log.topics });
    } catch {
      return null;
    }
  })
  .find((event) => event?.eventName === "FundCreated");
if (!created || created.eventName !== "FundCreated") throw new Error("FundCreated not found");
const fund = created.args.fund;
await api(`/drafts/${id}/deployed`, "POST", {
  fundAddress: fund,
  transactionHash: receipt.transactionHash,
});
const tokenAbi = parseAbi([
  "function mint(address,uint256)",
  "function approve(address,uint256) returns (bool)",
  "function balanceOf(address) view returns (uint256)",
]);
const fundAbi = parseAbi([
  "function contribute(uint256)",
  "function createProposal(address,uint256,string) returns (uint256)",
  "function vote(uint256,bool)",
  "function execute(uint256)",
  "function state(uint256) view returns (uint8)",
]);
const recipientBefore = await publicClient.readContract({
  address: deployment.tokenAddress,
  abi: tokenAbi,
  functionName: "balanceOf",
  args: [accountAt(2).address],
});
await send(0, deployment.tokenAddress, tokenAbi, "mint", [accountAt(0).address, 100n * 10n ** 6n]);
await send(0, deployment.tokenAddress, tokenAbi, "approve", [fund, 100n * 10n ** 6n]);
await send(0, fund, fundAbi, "contribute", [100n * 10n ** 6n]);
await send(0, fund, fundAbi, "createProposal", [
  accountAt(2).address,
  40n * 10n ** 6n,
  "Chi phí chuyến đi",
]);
await send(0, fund, fundAbi, "vote", [0n, true]);
await send(1, fund, fundAbi, "vote", [0n, true]);
await send(2, fund, fundAbi, "execute", [0n]);
const state = await publicClient.readContract({
  address: fund,
  abi: fundAbi,
  functionName: "state",
  args: [0n],
});
const recipientBalance = await publicClient.readContract({
  address: deployment.tokenAddress,
  abi: tokenAbi,
  functionName: "balanceOf",
  args: [accountAt(2).address],
});
if (state !== 4 || recipientBalance - recipientBefore !== 40n * 10n ** 6n)
  throw new Error("Local fund state or recipient balance mismatch");
let eventCount = 0;
for (let attempt = 0; attempt < 10; attempt++) {
  const history = await api<{ events: { event_name: string }[] }>(`/funds/${fund}/history`);
  eventCount = history.events.length;
  if (history.events.some((event) => event.event_name === "ProposalExecuted")) break;
  await new Promise((resolveWait) => setTimeout(resolveWait, 5000));
}
if (eventCount < 5) throw new Error(`Indexed history incomplete: ${eventCount} events`);
console.log(`Local end-to-end smoke passed. Fund: ${fund}`);
