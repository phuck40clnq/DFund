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
import { auditFund, packPolicy, voteTypedData } from "@dfund/shared";
import { createHash } from "node:crypto";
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
// Payouts above half the balance and every rule change need all three; approved proposals wait an hour.
const policy = { largeSpendBps: 5000, largeThreshold: 3, timelock: 3600, vetoThreshold: 2 };
const { id } = await api<{ id: string }>("/drafts", "POST", {
  name,
  description: "Kiểm thử đầy đủ luồng demo cục bộ",
  votingDuration: 86400,
  policy,
});
for (const i of [1, 2]) {
  const { inviteToken } = await api<{ inviteToken: string }>(`/drafts/${id}/invites`, "POST");
  await api(`/invites/${inviteToken}/accept`, "POST", undefined, i);
}
const factoryAbi = parseAbi([
  "function createFund(string,address[],uint256,uint256,(uint32,uint32,uint32,uint32)) returns (address)",
  "event FundCreated(address indexed fund,address indexed creator,string name)",
]);
const receipt = await send(0, deployment.factoryAddress, factoryAbi, "createFund", [
  name,
  accounts.slice(0, 3).map((account) => account.address),
  2n,
  86400n,
  [policy.largeSpendBps, policy.largeThreshold, policy.timelock, policy.vetoThreshold],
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
  "function queue(uint256)",
  "function veto(uint256)",
  "function cancel(uint256)",
  "function state(uint256) view returns (uint8)",
  "function policy() view returns (uint32,uint32,uint32,uint32)",
  "function votes(uint256,address) view returns (uint8)",
  "function attachEvidence(uint256,bytes32,string)",
]);

/** Anvil only: moves the chain clock forward and mines a block. */
async function skip(seconds: number) {
  const rpc = publicClient.request as (args: {
    method: string;
    params: unknown[];
  }) => Promise<unknown>;
  await rpc({ method: "evm_increaseTime", params: [seconds] });
  await rpc({ method: "evm_mine", params: [] });
}
const stateOf = (id: bigint) =>
  publicClient.readContract({ address: fund, abi: fundAbi, functionName: "state", args: [id] });
async function reverts(member: number, functionName: string, args: readonly unknown[]) {
  try {
    await publicClient.simulateContract({
      account: accountAt(member),
      address: fund,
      abi: fundAbi,
      functionName,
      args,
    } as never);
    return false;
  } catch {
    return true;
  }
}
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
// 40 of 100 is under the 50% tier, so two approvals are enough; the timelock still applies.
if ((await stateOf(0n)) !== 1) throw new Error("A small payout should be approved by two votes");
if (!(await reverts(1, "execute", [0n]))) throw new Error("Executed without being queued");
await send(1, fund, fundAbi, "queue", [0n]);
if (!(await reverts(1, "execute", [0n]))) throw new Error("Executed before the timelock ended");
await skip(3601);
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
// A rule change takes the stricter tier: two of three is not enough.
if ((await stateOf(2n)) !== 0) throw new Error("A rule change should need all three votes");
await send(1, fund, fundAbi, "vote", [2n, true]);
await send(0, fund, fundAbi, "queue", [2n]);
await skip(3601);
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
// Approval policy: veto, cancel, and a policy change by vote. Three members remain, all three needed.
const one = 10n ** 6n;
await send(1, fund, fundAbi, "createProposal", [
  0,
  accountAt(1).address,
  one,
  "Khoản bị phủ quyết",
]);
for (const member of [0, 1, 2]) await send(member, fund, fundAbi, "vote", [3n, true]);
await send(0, fund, fundAbi, "queue", [3n]);
await send(1, fund, fundAbi, "veto", [3n]);
await send(2, fund, fundAbi, "veto", [3n]);
if ((await stateOf(3n)) !== 8) throw new Error("Two vetoes should block the queued proposal");
await skip(3601);
if (!(await reverts(0, "execute", [3n]))) throw new Error("A vetoed proposal could be executed");
await send(1, fund, fundAbi, "createProposal", [0, accountAt(1).address, one, "Khoản bị hủy"]);
await send(1, fund, fundAbi, "cancel", [4n]);
if ((await stateOf(4n)) !== 7) throw new Error("The proposer could not cancel");
const looser = { largeSpendBps: 0, largeThreshold: 0, timelock: 3600, vetoThreshold: 0 };
await send(0, fund, fundAbi, "createProposal", [
  4,
  accountAt(0).address,
  packPolicy(looser),
  "Bỏ ngưỡng chi lớn",
]);
for (const member of [0, 1, 2]) await send(member, fund, fundAbi, "vote", [5n, true]);
await send(0, fund, fundAbi, "queue", [5n]);
await skip(3601);
await send(0, fund, fundAbi, "execute", [5n]);
const nextPolicy = await publicClient.readContract({
  address: fund,
  abi: fundAbi,
  functionName: "policy",
});
if (nextPolicy[0] !== 0 || nextPolicy[2] !== 3600 || nextPolicy[3] !== 0)
  throw new Error(`Policy change was not applied: ${nextPolicy.join(",")}`);
// Gasless voting: Bình signs the vote, the server's relayer pays the gas.
await send(0, fund, fundAbi, "createProposal", [
  0,
  accountAt(1).address,
  one,
  "Phiếu ký không tốn gas",
]);
const gaslessId = 6n;
const signed = await accountAt(1).signTypedData(
  voteTypedData(fund, foundry.id, gaslessId, true, accountAt(1).address),
);
await api(
  "/relay/vote",
  "POST",
  { fund, id: gaslessId.toString(), approve: true, signature: signed },
  1,
);
const relayedVote = await publicClient.readContract({
  address: fund,
  abi: fundAbi,
  functionName: "votes",
  args: [gaslessId, accountAt(1).address],
});
if (relayedVote !== 1) throw new Error("The relayed vote was not recorded");
const again = await api(
  "/relay/vote",
  "POST",
  { fund, id: gaslessId.toString(), approve: true, signature: signed },
  1,
).then(
  () => "ok",
  (error: Error) => error.message,
);
if (!again.includes("đã bỏ phiếu")) throw new Error(`A repeated relayed vote returned: ${again}`);
const forged = await accountAt(0).signTypedData(
  voteTypedData(fund, foundry.id, gaslessId, true, accountAt(2).address),
);
const forgedResult = await api(
  "/relay/vote",
  "POST",
  { fund, id: gaslessId.toString(), approve: true, signature: forged },
  2,
).then(
  () => "ok",
  (error: Error) => error.message,
);
if (!forgedResult.includes("Chữ ký")) throw new Error(`A forged vote returned: ${forgedResult}`);
const strangerRelay = await api(
  "/relay/vote",
  "POST",
  { fund, id: gaslessId.toString(), approve: true, signature: signed },
  3,
).then(
  () => "ok",
  (error: Error) => error.message,
);
if (!strangerRelay.includes("không thuộc quỹ"))
  throw new Error(`A non-member could relay: ${strangerRelay}`);

// Evidence: the file lives on the server, its SHA-256 is anchored on-chain.
const receiptText = Buffer.from("Hóa đơn khách sạn: 1.000.000đ", "utf8");
const digest = `0x${createHash("sha256").update(receiptText).digest("hex")}` as `0x${string}`;
await api(
  `/funds/${fund}/evidence`,
  "POST",
  { name: "hoa-don.txt", mimeType: "text/plain", data: receiptText.toString("base64"), digest },
  1,
);
const wrongDigest = await api(
  `/funds/${fund}/evidence`,
  "POST",
  {
    name: "x.txt",
    mimeType: "text/plain",
    data: receiptText.toString("base64"),
    digest: `0x${"00".repeat(32)}`,
  },
  1,
).then(
  () => "ok",
  (error: Error) => error.message,
);
if (!wrongDigest.includes("không khớp"))
  throw new Error(`A wrong digest was accepted: ${wrongDigest}`);
const badType = await api(
  `/funds/${fund}/evidence`,
  "POST",
  { name: "x.exe", mimeType: "application/x-msdownload", data: "AAAA" },
  1,
).then(
  () => "ok",
  (error: Error) => error.message,
);
if (!badType.includes("Chỉ nhận")) throw new Error(`An executable was accepted: ${badType}`);
await send(1, fund, fundAbi, "attachEvidence", [gaslessId, digest, "Hóa đơn khách sạn"]);
const evidence = await api<{
  evidence: { digest: string; label: string; file_name: string | null }[];
}>(`/funds/${fund}/evidence?proposal=${gaslessId}`, "GET", undefined, 0);
const listed = evidence.evidence[0];
if (
  evidence.evidence.length !== 1 ||
  listed?.digest !== digest ||
  listed.file_name !== "hoa-don.txt"
)
  throw new Error(`Evidence was not listed with its file: ${JSON.stringify(evidence)}`);
const download = await fetch(`http://127.0.0.1:3001/funds/${fund}/evidence/${digest}`, {
  headers: { Cookie: cookies[0] ?? "" },
});
const downloaded = Buffer.from(await download.arrayBuffer());
if (
  !download.ok ||
  !downloaded.equals(receiptText) ||
  !download.headers.get("content-disposition")?.startsWith("attachment")
)
  throw new Error("The stored evidence did not download intact");
const outsiderFile = await fetch(`http://127.0.0.1:3001/funds/${fund}/evidence/${digest}`, {
  headers: { Cookie: cookies[3] ?? "" },
});
if (outsiderFile.status !== 403)
  throw new Error(`A non-member could read evidence (${outsiderFile.status})`);

// Wallet recovery: Chi's wallet is replaced by a new one; it needs every other member and waits three days.
const recovered = mnemonicToAccount("test test test test test test test test test test test junk", {
  addressIndex: 4,
}).address;
await send(0, fund, fundAbi, "createProposal", [
  5,
  accountAt(2).address,
  BigInt(recovered),
  "Chi mất ví, đổi sang ví mới",
]);
const recoveryId = 7n;
await send(0, fund, fundAbi, "vote", [recoveryId, true]);
if ((await stateOf(recoveryId)) !== 0) throw new Error("One vote should not replace a member");
await send(1, fund, fundAbi, "vote", [recoveryId, true]);
if ((await stateOf(recoveryId)) !== 1)
  throw new Error("Every other member approving should be enough");
await send(0, fund, fundAbi, "queue", [recoveryId]);
await skip(3601);
if (!(await reverts(0, "execute", [recoveryId])))
  throw new Error("A replacement skipped the recovery delay");
await skip(3 * 86400);
await send(0, fund, fundAbi, "execute", [recoveryId]);
const roster = await publicClient.readContract({
  address: fund,
  abi: fundAbi,
  functionName: "members",
});
if (roster.includes(accountAt(2).address) || !roster.includes(recovered))
  throw new Error("The member was not replaced on-chain");
const afterRecovery = await api<{ members: { address: string }[] }>(
  `/funds/${fund}/members`,
  "GET",
  undefined,
  0,
);
if (
  !afterRecovery.members.some((member) => member.address.toLowerCase() === recovered.toLowerCase())
)
  throw new Error("The server did not learn about the replacement wallet");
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
