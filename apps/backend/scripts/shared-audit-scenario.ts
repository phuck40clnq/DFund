/**
 * Live check of the SharedFund audit (plan-1112 B6): on a throwaway Anvil, drive one fund through every event the
 * contract emits, then run `auditSharedFund` while the fund is open and after it is dissolved. Every check must pass.
 *   pnpm --filter @dfund/backend audit:scenario [--keep]
 * Needs `forge build` output in contracts/out. Uses port 18545 (SCENARIO_PORT), never the demo's 8545.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  decodeEventLog,
  http,
  keccak256,
  toHex,
  type Abi,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import {
  auditSharedFund,
  packPolicy,
  sharedFactoryAbi,
  sharedFundAbi,
  type SharedAuditReport,
} from "@dfund/shared";

const root = resolve(import.meta.dirname, "../../..");
const port = Number(process.env.SCENARIO_PORT ?? 18545);
const rpc = `http://127.0.0.1:${port}`;
const keep = process.argv.includes("--keep");
const local = resolve(root, `.tools/foundry/anvil${process.platform === "win32" ? ".exe" : ""}`);
const anvil = spawn(existsSync(local) ? local : "anvil", ["--port", String(port), "--silent"], {
  stdio: "ignore",
});
const stop = () => anvil.kill();
process.on("exit", stop);

type Artifact = { abi: Abi; bytecode: { object: Hex } };
const artifact = (name: string) =>
  JSON.parse(
    readFileSync(resolve(root, `contracts/out/${name}.sol/${name}.json`), "utf8"),
  ) as Artifact;
const tokenArtifact = artifact("TreasuryTestUSD");
const factoryArtifact = artifact("SharedFundFactory");

const transport = http(rpc);
const client = createPublicClient({ chain: foundry, transport, pollingInterval: 50 });
const tester = createTestClient({ chain: foundry, mode: "anvil", transport });
const account = (addressIndex: number) =>
  mnemonicToAccount("test test test test test test test test test test test junk", {
    addressIndex,
  });
type Account = ReturnType<typeof account>;
const [deployer, A, B, C, D, E, F, X, Y, R] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(account) as [
  Account,
  Account,
  Account,
  Account,
  Account,
  Account,
  Account,
  Account,
  Account,
  Account,
];
const u = (whole: number) => BigInt(Math.round(whole * 1_000_000));
const tokenAbi = tokenArtifact.abi;

for (let tries = 0; ; tries++) {
  try {
    await client.getChainId();
    break;
  } catch (error) {
    if (tries > 100) throw error;
    await new Promise((done) => setTimeout(done, 100));
  }
}

async function send(
  who: Account,
  address: Address,
  abi: Abi,
  functionName: string,
  args: readonly unknown[] = [],
) {
  const wallet = createWalletClient({ account: who, chain: foundry, transport });
  const hash = await wallet.writeContract({ address, abi, functionName, args } as never);
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${functionName} reverted`);
  return receipt;
}
async function deploy(item: Artifact, args: readonly unknown[]) {
  const wallet = createWalletClient({ account: deployer, chain: foundry, transport });
  const hash = await wallet.deployContract({
    abi: item.abi,
    bytecode: item.bytecode.object,
    args,
  } as never);
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (!receipt.contractAddress) throw new Error("deployment failed");
  return receipt.contractAddress;
}
const wait = async (seconds: number) => {
  await tester.increaseTime({ seconds });
  await tester.mine({ blocks: 1 });
};

const token = await deploy(tokenArtifact, [deployer.address]);
const factory = await deploy(factoryArtifact, [token]);
let payment = 0;
const credit = (who: Account, amount: bigint) =>
  send(deployer, token, tokenAbi, "credit", [keccak256(toHex(++payment)), who.address, amount]);
for (const who of [A, B, C, E, X, Y]) await credit(who, u(1000));

const created = await send(A, factory, sharedFactoryAbi, "createFund", [
  "Audit scenario",
  [A, B, C, D].map((who) => who.address),
  3n,
  3600n,
  { largeSpendBps: 2000, largeThreshold: 4, timelock: 60, vetoThreshold: 2 },
]);
let fund: Address | undefined;
for (const log of created.logs)
  try {
    const event = decodeEventLog({ abi: sharedFactoryAbi, data: log.data, topics: log.topics });
    if (event.eventName === "FundCreated") fund = event.args.fund;
  } catch {
    /* the fund's own events */
  }
if (!fund) throw new Error("FundCreated missing");
const at = fund;
const call = (who: Account, functionName: string, args: readonly unknown[] = []) =>
  send(who, at, sharedFundAbi as Abi, functionName, args);
const pay = async (who: Account, functionName: "contribute" | "donate", amount: bigint) => {
  await send(who, token, tokenAbi, "approve", [at, amount]);
  await call(who, functionName, [amount]);
};
let next = 0n;
const propose = async (
  who: Account,
  kind: number,
  target: Address,
  value: bigint,
  text: string,
) => {
  await call(who, "createProposal", [kind, target, value, text]);
  return next++;
};
const vote = async (id: bigint, voters: Account[], approve = true) => {
  for (const who of voters) await call(who, "vote", [id, approve]);
};
const ZERO = "0x0000000000000000000000000000000000000000" as Address;
const balanceOf = (who: Address) =>
  client.readContract({
    address: token,
    abi: tokenAbi,
    functionName: "balanceOf",
    args: [who],
  }) as Promise<bigint>;

function expectClean(report: SharedAuditReport, when: string) {
  const failed = report.checks.filter((check) => !check.ok);
  console.log(
    `\n${when}: ${report.checks.length} checks, ${report.events.length} fund events, ${report.transfers} token transfers`,
  );
  for (const check of report.checks)
    console.log(`  ${check.ok ? "PASS" : "FAIL"} ${check.id}: ${check.detail}`);
  if (failed.length) throw new Error(`${failed.length} checks failed ${when}`);
}

// Money in: contributions, a donation and a direct transfer.
await pay(A, "contribute", u(400));
await pay(B, "contribute", u(400));
await pay(C, "contribute", u(200));
await pay(X, "donate", u(300));
await send(Y, token, tokenAbi, "transfer", [at, u(10)]);

// #0 small payment (3 approvals), executed by an outsider; #1 large payment (4 approvals), one veto is not enough.
const p0 = await propose(A, 0, R.address, u(100), "Small payment");
await vote(p0, [A, B, C]);
await wait(61);
await call(X, "execute", [p0]);
const p1 = await propose(A, 0, R.address, u(500), "Large payment");
await vote(p1, [A, B, C, D]);
await call(D, "veto", [p1]);
await wait(61);
await call(R, "execute", [p1]);

// #2 is superseded when D, who never contributed, leaves.
const p2 = await propose(B, 0, R.address, u(5), "Superseded");
await vote(p2, [A]);
await call(D, "leave");

// #3 adds E; E contributes. #4 changes the policy, #5 the threshold.
const p3 = await propose(A, 1, E.address, 0n, "Add E");
await vote(p3, [A, B, C]);
await wait(61);
await call(A, "execute", [p3]);
await pay(E, "contribute", u(200));
const p4 = await propose(
  A,
  4,
  ZERO,
  packPolicy({ largeSpendBps: 0, largeThreshold: 0, timelock: 120, vetoThreshold: 1 }),
  "New rules",
);
await vote(p4, [A, B, C, E]);
await wait(121);
await call(A, "execute", [p4]);
const p5 = await propose(B, 3, ZERO, 4n, "Four votes");
await vote(p5, [A, B, C]);
await wait(121);
await call(B, "execute", [p5]);

// #6 vetoed, #7 rejected, #8 cancelled, #9 a request with evidence, #10 vetoed by the member being replaced.
const p6 = await propose(A, 0, R.address, u(50), "Vetoed");
await vote(p6, [A, B, C, E]);
await call(C, "veto", [p6]);
const p7 = await propose(A, 0, R.address, u(60), "Rejected");
await vote(p7, [B], false);
const p8 = await propose(A, 0, R.address, u(70), "Cancelled");
await call(A, "cancel", [p8]);
await call(B, "createRequestProposal", [R.address, u(30), "Request", keccak256(toHex("request"))]);
const p9 = next++;
await call(C, "attachEvidence", [p9, keccak256(toHex("receipt")), "Receipt"]);
await vote(p9, [A, B, C, E]);
await wait(121);
await call(X, "execute", [p9]);
const p10 = await propose(A, 5, E.address, BigInt(Y.address), "Replace E");
await call(E, "veto", [p10]);

// #11 replaces C with F after the recovery delay; #12 removes B, who is paid out and the threshold clamps.
const p11 = await propose(A, 5, C.address, BigInt(F.address), "Replace C");
await vote(p11, [A, B, E]);
await wait(3 * 86400 + 1);
await call(A, "execute", [p11]);
const p12 = await propose(A, 2, B.address, 0n, "Remove B");
await vote(p12, [A, B, E, F]);
await wait(121);
await call(E, "execute", [p12]);

// #13 spends everything, so member capital reaches 0 and the next contribution resets the units.
const p13 = await propose(A, 0, R.address, await balanceOf(at), "Spend all");
await vote(p13, [A, E, F]);
await wait(121);
await call(A, "execute", [p13]);
await pay(A, "contribute", u(50));
await pay(E, "contribute", u(25));
await pay(X, "donate", u(40));
expectClean(await auditSharedFund(client as PublicClient, at, { chunk: 100_000n }), "Open fund");

// #14 dissolves: the common pool goes to X; then every member claims, the last one takes the rest.
const p14 = await propose(E, 6, X.address, 0n, "Close");
await vote(p14, [A, E, F]);
await wait(121);
await call(F, "execute", [p14]);
await send(Y, token, tokenAbi, "transfer", [at, u(1)]);
for (const who of [E, F, A]) await call(who, "claim");
const report = await auditSharedFund(client as PublicClient, at, { chunk: 100_000n });
expectClean(report, "Dissolved fund");
if (report.balance !== 0n) throw new Error(`Dissolved fund still holds ${report.balance}`);
const names = new Set(report.events.map((event) => event.name));
console.log(`\nEvent kinds seen: ${names.size} of 19 (${[...names].sort().join(", ")})`);
if (names.size !== 19) throw new Error("The scenario did not emit every SharedFund event");
console.log(`\nAudit scenario passed. Fund ${at} on ${rpc}`);
if (keep) {
  console.log("Anvil keeps running (--keep). Press Ctrl+C to stop.");
  process.off("exit", stop);
  process.on("SIGINT", () => {
    stop();
    process.exit(0);
  });
} else stop();
