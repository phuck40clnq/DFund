import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  createTestClient,
  createWalletClient,
  createPublicClient,
  http,
  decodeEventLog,
  type Address,
  type Abi,
} from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import {
  factoryAbi,
  fundAbi,
  sharedFundAbi,
  treasuryAbi,
  tokenAbi,
  auditFund,
  auditSharedFund,
} from "@dfund/shared";
const deployment = JSON.parse(
  readFileSync(
    process.env.LOCAL_DEPLOYMENT_FILE ??
      resolve(import.meta.dirname, "../../../deployments/local.json"),
    "utf8",
  ),
) as { tokenAddress: Address; factoryAddress: Address };
const accounts = [0, 1, 2].map((addressIndex) =>
  mnemonicToAccount("test test test test test test test test test test test junk", {
    addressIndex,
  }),
);
// Overrides exist only to rehearse against a second, throwaway chain; `pnpm test:local` never sets them.
const apiUrl = process.env.SMOKE_API_URL ?? "http://127.0.0.1:3001";
const transport = http(process.env.LOCAL_RPC_URL ?? "http://127.0.0.1:8545"),
  client = createPublicClient({ chain: foundry, transport, pollingInterval: 100 });
const wallets = accounts.map((account) =>
  createWalletClient({ account, chain: foundry, transport }),
);
const cookies: string[] = [];
function accountAt(index: number) {
  const account = accounts[index];
  if (!account) throw new Error("Unknown test account");
  return account;
}
function walletAt(index: number) {
  const wallet = wallets[index];
  if (!wallet) throw new Error("Unknown test wallet");
  return wallet;
}
async function api<T = Record<string, unknown>>(
  role: number,
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      // Fastify rejects an empty body sent as JSON, so only label requests that carry one.
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      Cookie: cookies[role] ?? "",
      Origin: "http://127.0.0.1:5173",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const cookie = response.headers.get("set-cookie");
  if (cookie) cookies[role] = cookie.split(";")[0] ?? "";
  const data = await response.json();
  if (!response.ok) throw new Error(`${path}: ${response.status} ${JSON.stringify(data)}`);
  return data as T;
}
// New funds are SharedFunds unless the server runs in fallback mode (plan-1112, 05-app.md §2.3).
const config = await api<{ factoryAddress: Address; fallbackMode: boolean }>(0, "/config");
const shared = !config.fallbackMode;
const policy = { largeSpendBps: 0, largeThreshold: 0, timelock: shared ? 60 : 0, vetoThreshold: 0 };
async function send(
  role: number,
  address: Address,
  abi: Abi,
  functionName: string,
  args: readonly unknown[],
) {
  const hash = await walletAt(role).writeContract({ address, abi, functionName, args });
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(functionName + " reverted");
  return receipt;
}
for (let role = 0; role < 3; role++) {
  const { message } = await api<{ message: string }>(role, "/auth/challenge", "POST", {
    address: accountAt(role).address,
  });
  await api(role, "/auth/verify", "POST", {
    address: accountAt(role).address,
    signature: await accountAt(role).signMessage({ message }),
    displayName: ["Alex", "Blake", "Casey"][role],
  });
}
const org = await api<{ id: string }>(0, "/organizations", "POST", {
  name: "Smoke-test community",
  description: "End-to-end V2 verification",
});
const invite = await api<{ token: string }>(0, `/organizations/${org.id}/invites`, "POST");
await api(2, `/organization-invites/${invite.token}/accept`, "POST");
const draft = await api<{ id: string }>(0, "/drafts", "POST", {
  name: "V2 smoke fund",
  description: "A council-controlled community fund",
  votingDuration: 86400,
  organizationId: org.id,
  policy,
});
const councilInvite = await api<{ inviteToken: string }>(0, `/drafts/${draft.id}/invites`, "POST");
await api(1, `/invites/${councilInvite.inviteToken}/accept`, "POST");
const created = await send(0, config.factoryAddress, factoryAbi, "createFund", [
  "V2 smoke fund",
  accounts.slice(0, 2).map((a) => a.address),
  2n,
  86400n,
  policy,
]);
let fund: Address | undefined;
for (const log of created.logs) {
  try {
    const event = decodeEventLog({ abi: factoryAbi, data: log.data, topics: log.topics });
    if (event.eventName === "FundCreated") fund = event.args.fund;
  } catch {
    /* Other events. */
  }
}
if (!fund) throw new Error("Fund creation event missing");
await api(0, `/drafts/${draft.id}/deployed`, "POST", {
  fundAddress: fund,
  transactionHash: created.transactionHash,
});
const key = randomUUID();
await api(2, "/test-funding", "POST", { key, amount: 100, scenario: "success" });
const balance = await client.readContract({
  address: deployment.tokenAddress,
  abi: tokenAbi,
  functionName: "balanceOf",
  args: [accountAt(2).address],
});
await api(2, "/test-funding", "POST", { key, amount: 100, scenario: "success" });
if (
  (await client.readContract({
    address: deployment.tokenAddress,
    abi: tokenAbi,
    functionName: "balanceOf",
    args: [accountAt(2).address],
  })) !== balance
)
  throw new Error("Repeated payment credited twice");
await send(2, deployment.tokenAddress, tokenAbi, "approve", [fund, 100000000n]);
// A non-member gives to a SharedFund by donating; the old club treasury called this contributing.
if (shared) await send(2, fund, sharedFundAbi, "donate", [100000000n]);
else await send(2, fund, fundAbi, "contribute", [100000000n]);
if (
  await client.readContract({
    address: fund,
    abi: fundAbi,
    functionName: "isMember",
    args: [accountAt(2).address],
  })
)
  throw new Error("A donor unexpectedly became an approver");
const request = await api<{ id: string }>(2, `/funds/${fund}/requests`, "POST", {
  title: "Learning materials",
  details: "Books and materials for a community workshop.",
  amount: "25",
  recipient: accountAt(2).address,
});
await api(0, `/requests/${request.id}/review`, "POST", {
  status: "changes_requested",
  note: "Please include the budget breakdown.",
});
await api(2, `/requests/${request.id}`, "PATCH", {
  details: "Books: 15 tUSD. Printed materials: 10 tUSD.",
});
await api(0, `/requests/${request.id}/review`, "POST", { status: "ready" });
const details = await api<{ request: { digest: `0x${string}` } }>(2, `/requests/${request.id}`);
await send(0, fund, shared ? sharedFundAbi : treasuryAbi, "createRequestProposal", [
  accountAt(2).address,
  25000000n,
  "Learning materials",
  details.request.digest,
]);
await api(0, `/requests/${request.id}/link`, "POST", { proposalId: "0" });
await send(0, fund, fundAbi, "vote", [0n, true]);
await send(1, fund, fundAbi, "vote", [0n, true]);
if (shared) {
  // SharedFund always waits after the deciding vote; then anyone can execute, here a non-member.
  const testClient = createTestClient({ chain: foundry, mode: "anvil", transport });
  await testClient.increaseTime({ seconds: 60 });
  await testClient.mine({ blocks: 1 });
  await send(2, fund, sharedFundAbi, "execute", [0n]);
} else await send(0, fund, fundAbi, "execute", [0n]);
await api(2, `/requests/${request.id}/result`, "POST", {
  result: "Materials delivered and shared with workshop participants.",
});
if (shared) {
  // The independent SharedFund audit (plan-1112 B6) and the indexed history must both agree.
  const [executed, history, report] = await Promise.all([
    client.readContract({ address: fund, abi: sharedFundAbi, functionName: "state", args: [0n] }),
    api<{ events: { event_name: string }[] }>(1, `/funds/${fund}/history`),
    auditSharedFund(client as unknown as Parameters<typeof auditSharedFund>[0], fund),
  ]);
  if (executed !== 5) throw new Error("The SharedFund proposal was not executed");
  const failures = report.checks.filter((check) => !check.ok);
  if (failures.length) throw new Error(JSON.stringify(failures));
  if (!history.events.some((event) => event.event_name === "ProposalApproved"))
    throw new Error("The indexer did not record SharedFund events");
  console.log(
    "SharedFund smoke test passed: organization, invitation, test payment retry, donation, request revision, approval, waiting period, execution by a non-member, outcome, indexed history and independent audit.",
  );
} else {
  const report = await auditFund(client as unknown as Parameters<typeof auditFund>[0], fund);
  const failures = report.checks.filter((check) => !check.ok);
  if (failures.length) throw new Error(JSON.stringify(failures));
  console.log(
    "V2 smoke test passed: organization, invitation, test payment retry, donation, request revision, approval, execution, outcome and independent audit.",
  );
}
