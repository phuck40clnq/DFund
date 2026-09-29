import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  http,
  parseAbi,
  type Address,
  type PublicClient,
} from "viem";
import { auditFund } from "@dfund/shared";
import { mnemonicToAccount } from "viem/accounts";
import { foundry } from "viem/chains";

const root = resolve(import.meta.dirname, "../../..");
const deployment = JSON.parse(readFileSync(resolve(root, "deployments/local.json"), "utf8")) as {
  tokenAddress: Address;
  factoryAddress: Address;
};
const transport = http("http://127.0.0.1:8545");
const publicClient = createPublicClient({ chain: foundry, transport });
// Accounts 0-2 form the fund; account 3 is a friend who joins later by a vote.
const accounts = [0, 1, 2, 3].map((addressIndex) =>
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
    { address: accountAt(i).address, signature, displayName: ["An", "Bình", "Chi", "Dũng"][i] },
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
  accounts.slice(0, 3).map((account) => account.address),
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
  "function createProposal(uint8,address,uint256,string) returns (uint256)",
  "function leave()",
  "function isMember(address) view returns (bool)",
  "function members() view returns (address[])",
  "function threshold() view returns (uint256)",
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
  0,
  accountAt(2).address,
  40n * 10n ** 6n,
  "Chi phí chuyến đi",
]);
await send(0, fund, fundAbi, "vote", [0n, true]);
await send(1, fund, fundAbi, "vote", [0n, true]);
// Only members who voted to approve may execute; Chi abstained, so the call must revert.
let outsiderExecuted = true;
try {
  await publicClient.simulateContract({
    account: accountAt(2),
    address: fund,
    abi: [...fundAbi, ...parseAbi(["error NotApprover()"])],
    functionName: "execute",
    args: [0n],
  });
} catch {
  outsiderExecuted = false;
}
if (outsiderExecuted) throw new Error("A member who did not approve was able to execute");
await send(1, fund, fundAbi, "execute", [0n]);
const state = await publicClient.readContract({
  address: fund,
  abi: fundAbi,
  functionName: "state",
  args: [0n],
});
// The unsuccessful branch: two rejections out of three make approval impossible.
await send(1, fund, fundAbi, "createProposal", [0, accountAt(1).address, 1n, "Đề xuất bị bác"]);
await send(0, fund, fundAbi, "vote", [1n, false]);
await send(2, fund, fundAbi, "vote", [1n, false]);
const rejected = await publicClient.readContract({
  address: fund,
  abi: fundAbi,
  functionName: "state",
  args: [1n],
});
if (rejected !== 2) throw new Error(`Expected proposal 1 to be rejected, got state ${rejected}`);
const { members } = await api<{ members: { displayName: string }[] }>(
  `/funds/${fund}/members`,
  "GET",
  undefined,
  2,
);
if (
  members
    .map((member) => member.displayName)
    .sort()
    .join() !== "An,Bình,Chi"
)
  throw new Error("Member names were not returned for the fund");
const outsider = await fetch(`http://127.0.0.1:3001/funds/${fund}/history`);
if (outsider.status !== 401) throw new Error(`Anonymous history returned ${outsider.status}`);
const badId = await api<unknown>("/drafts/not-a-uuid").then(
  () => "ok",
  (error: Error) => error.message,
);
if (!badId.includes("Không tìm thấy")) throw new Error(`Malformed draft id returned: ${badId}`);
const recipientBalance = await publicClient.readContract({
  address: deployment.tokenAddress,
  abi: tokenAbi,
  functionName: "balanceOf",
  args: [accountAt(2).address],
});
if (state !== 4 || recipientBalance - recipientBefore !== 40n * 10n ** 6n)
  throw new Error("Local fund state or recipient balance mismatch");
// Governance: the members vote a friend in, the friend contributes, then leaves with their share.
const newcomer = accountAt(3).address;
const memberCount = () =>
  publicClient
    .readContract({ address: fund, abi: fundAbi, functionName: "members" })
    .then((list) => list.length);
await send(0, fund, fundAbi, "createProposal", [1, newcomer, 0n, "Mời Dũng vào quỹ"]);
await send(0, fund, fundAbi, "vote", [2n, true]);
await send(2, fund, fundAbi, "vote", [2n, true]);
await send(0, fund, fundAbi, "execute", [2n]);
if ((await memberCount()) !== 4) throw new Error("Member was not added by the vote");
// The server follows the chain: the new member gets access without any invite.
const joined = await api<{ members: { displayName: string }[] }>(
  `/funds/${fund}/members`,
  "GET",
  undefined,
  3,
);
if (joined.members.length !== 4) throw new Error("Server did not learn about the new member");
await send(3, deployment.tokenAddress, tokenAbi, "mint", [newcomer, 60n * 10n ** 6n]);
await send(3, deployment.tokenAddress, tokenAbi, "approve", [fund, 60n * 10n ** 6n]);
await send(3, fund, fundAbi, "contribute", [60n * 10n ** 6n]);
const beforeLeaving = await publicClient.readContract({
  address: deployment.tokenAddress,
  abi: tokenAbi,
  functionName: "balanceOf",
  args: [newcomer],
});
await send(3, fund, fundAbi, "leave", []);
const afterLeaving = await publicClient.readContract({
  address: deployment.tokenAddress,
  abi: tokenAbi,
  functionName: "balanceOf",
  args: [newcomer],
});
// 60 of a 160 contribution pool that holds 120 tUSD (100 - 40 spent + 60) is worth 45 tUSD.
if (afterLeaving - beforeLeaving !== 45n * 10n ** 6n)
  throw new Error(`Unexpected exit refund: ${afterLeaving - beforeLeaving}`);
if ((await memberCount()) !== 3) throw new Error("Member did not leave");
const removedAccess = await fetch(`http://127.0.0.1:3001/funds/${fund}/history`, {
  headers: { Cookie: cookies[3] ?? "" },
});
if (removedAccess.status !== 403)
  throw new Error(`A member who left still has access (${removedAccess.status})`);
// History syncs on demand, so every event must be visible on the first request.
const history = await api<{
  events: { event_name: string; block_time: string | null }[];
  stale: boolean;
}>(`/funds/${fund}/history`);
const executed = history.events.some((event) => event.event_name === "ProposalExecuted");
if (!executed || history.events.length < 14)
  throw new Error(
    `Indexed history incomplete: ${history.events.length} events (stale: ${history.stale})`,
  );
if (history.events.some((event) => !event.block_time))
  throw new Error("Indexed events are missing block timestamps");
// The independent audit reads only the chain, so it must agree with everything above.
const audit = await auditFund(publicClient as unknown as PublicClient, fund);
const broken = audit.checks.filter((check) => !check.ok);
if (broken.length)
  throw new Error(
    `Independent audit failed: ${broken.map((c) => `${c.id}: ${c.detail}`).join("; ")}`,
  );
console.log(
  `Independent audit passed ${audit.checks.length} checks over ${audit.events.length} events.`,
);
console.log(`Local end-to-end smoke passed. Fund: ${fund}`);
