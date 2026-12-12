import assert from "node:assert/strict";
import { test } from "node:test";
import type { Address, Hex } from "viem";
import { checkFund, type FundEvent, type FundSnapshot } from "./audit.js";

const A = "0x00000000000000000000000000000000000000a1" as Address;
const B = "0x00000000000000000000000000000000000000b2" as Address;
const C = "0x00000000000000000000000000000000000000c3" as Address;
const D = "0x00000000000000000000000000000000000000d4" as Address;
const X = "0x00000000000000000000000000000000000000f9" as Address;

let counter = 0;
const at = <T extends object>(event: T) =>
  ({
    blockNumber: BigInt(++counter),
    logIndex: 0,
    transactionHash: `0x${counter.toString(16).padStart(64, "0")}` as Hex,
    ...event,
  }) as unknown as FundEvent;

/** A → 100 in; proposal 0 spends 40 (A, B approve, B executes); D is voted in and leaves with 45. */
function honest() {
  counter = 0;
  const events: FundEvent[] = [
    at({ name: "Contribution", member: A, amount: 100n }),
    at({ name: "ProposalCreated", id: 0n, proposer: A, recipient: C, amount: 40n, kind: 0 }),
    at({ name: "VoteCast", id: 0n, member: A, approve: true }),
    at({ name: "VoteCast", id: 0n, member: B, approve: true }),
    at({ name: "ProposalExecuted", id: 0n, executor: B, recipient: C, amount: 40n }),
    at({ name: "ProposalCreated", id: 1n, proposer: A, recipient: D, amount: 0n, kind: 1 }),
    at({ name: "VoteCast", id: 1n, member: A, approve: true }),
    at({ name: "VoteCast", id: 1n, member: C, approve: true }),
    at({ name: "MemberAdded", member: D }),
    at({ name: "ProposalExecuted", id: 1n, executor: A, recipient: D, amount: 0n }),
    at({ name: "Contribution", member: D, amount: 60n }),
    at({ name: "MemberRemoved", member: D, refund: 45n, voluntary: true }),
    at({ name: "ThresholdChanged", threshold: 2n }),
  ];
  const snapshot: FundSnapshot = {
    members: [A, B, C],
    threshold: 2n,
    balance: 75n, // 100 - 40 + 60 - 45
    totalContributions: 100n,
    contributions: new Map([
      [A.toLowerCase(), 100n],
      [B.toLowerCase(), 0n],
      [C.toLowerCase(), 0n],
    ]),
    proposals: [
      { approvals: 2, rejections: 0, executed: true, kind: 0 },
      { approvals: 2, rejections: 0, executed: true, kind: 1 },
    ],
  };
  return { events, snapshot };
}

const proposalAt = (snapshot: FundSnapshot, index: number) => {
  const proposal = snapshot.proposals[index];
  if (!proposal) throw new Error(`missing proposal ${index}`);
  return proposal;
};

const failing = (checks: ReturnType<typeof checkFund>) =>
  checks.filter((check) => !check.ok).map((check) => check.id);

test("organization treasury donations are not restricted to approvers", () => {
  const events = [at({ name: "Contribution", member: X, amount: 100n })];
  const snapshot: FundSnapshot = {
    treasury: true,
    members: [A, B],
    threshold: 2n,
    balance: 100n,
    totalContributions: 100n,
    contributions: new Map([[X.toLowerCase(), 100n]]),
    proposals: [],
  };
  assert.deepEqual(failing(checkFund(snapshot, events)), []);
  assert.ok(failing(checkFund({ ...snapshot, treasury: false }, events)).length > 0);
});

test("organization treasury verification detects a refund on approver removal", () => {
  const events = [
    at({ name: "Contribution", member: X, amount: 100n }),
    at({ name: "MemberRemoved", member: C, refund: 10n, voluntary: false }),
  ];
  const snapshot: FundSnapshot = {
    treasury: true,
    members: [A, B],
    threshold: 2n,
    balance: 90n,
    totalContributions: 100n,
    contributions: new Map([[X.toLowerCase(), 100n]]),
    proposals: [],
  };
  assert.ok(failing(checkFund(snapshot, events)).length > 0);
});

test("an honest history passes every check", () => {
  const { events, snapshot } = honest();
  assert.deepEqual(failing(checkFund(snapshot, events)), []);
});

test("events are replayed in chain order even when supplied shuffled", () => {
  const { events, snapshot } = honest();
  assert.deepEqual(failing(checkFund(snapshot, [...events].reverse())), []);
});

test("money that left the fund without an event is caught", () => {
  const { events, snapshot } = honest();
  assert.deepEqual(failing(checkFund({ ...snapshot, balance: 30n }, events)), ["balance"]);
});

test("tokens sent straight to the fund are reported, not flagged as fraud", () => {
  const { events, snapshot } = honest();
  const checks = checkFund({ ...snapshot, balance: 80n }, events);
  assert.deepEqual(failing(checks), []);
  assert.match(
    checks.find((check) => check.id === "balance")?.detail ?? "",
    /transferred directly/,
  );
});

test("a vote count that differs from the vote events is caught", () => {
  const { events, snapshot } = honest();
  const proposals = [{ ...proposalAt(snapshot, 0), approvals: 3 }, proposalAt(snapshot, 1)];
  assert.deepEqual(failing(checkFund({ ...snapshot, proposals }, events)), ["tally"]);
});

test("a payout executed twice is caught", () => {
  const { events, snapshot } = honest();
  const again = at({ name: "ProposalExecuted", id: 0n, executor: A, recipient: C, amount: 40n });
  assert.ok(failing(checkFund(snapshot, [...events, again])).includes("executed-once"));
});

test("an action by someone who was never a member is caught", () => {
  const { events, snapshot } = honest();
  const intruder = at({ name: "VoteCast", id: 0n, member: X, approve: true });
  assert.ok(failing(checkFund(snapshot, [...events, intruder])).includes("actors"));
});

test("a member acting after being removed is caught", () => {
  const { events, snapshot } = honest();
  const late = at({ name: "Contribution", member: D, amount: 1n });
  assert.ok(failing(checkFund(snapshot, [...events, late])).includes("actors"));
});

test("voting twice on one proposal is caught", () => {
  const { events, snapshot } = honest();
  const twice = at({ name: "VoteCast", id: 0n, member: A, approve: false });
  assert.ok(failing(checkFund(snapshot, [...events, twice])).includes("one-vote"));
});

test("a payout without a majority of votes is caught", () => {
  const { events, snapshot } = honest();
  const thin = events.filter(
    (event) => !(event.name === "VoteCast" && event.member === B && event.id === 0n),
  );
  const proposals = [{ ...proposalAt(snapshot, 0), approvals: 1 }, proposalAt(snapshot, 1)];
  assert.ok(failing(checkFund({ ...snapshot, proposals }, thin)).includes("majority-exec"));
});

test("contributions that do not add up are caught", () => {
  const { events, snapshot } = honest();
  const contributions = new Map(snapshot.contributions).set(A.toLowerCase(), 90n);
  assert.deepEqual(failing(checkFund({ ...snapshot, contributions }, events)), ["contributions"]);
});

test("a threshold that is not a majority is caught", () => {
  const { events, snapshot } = honest();
  const checks = checkFund({ ...snapshot, threshold: 1n }, events);
  assert.ok(failing(checks).includes("threshold"));
  assert.ok(failing(checks).includes("threshold-log"));
});

test("a missing proposal event is caught", () => {
  const { events, snapshot } = honest();
  const trimmed = events.filter((event) => !(event.name === "ProposalCreated" && event.id === 1n));
  assert.ok(failing(checkFund(snapshot, trimmed)).includes("proposals"));
});

/** An event placed right after the queue event (block 6) and before the execution (block 7). */
const whileWaiting = (event: object, logIndex = 1) =>
  ({ ...at(event), blockNumber: 6n, logIndex }) as unknown as FundEvent;

/** Three members, 2-of-3, one day timelock, two vetoes block. One payout is queued and executed. */
function withTimelock() {
  counter = 0;
  const policy = { largeSpendBps: 0, largeThreshold: 0, timelock: 86_400, vetoThreshold: 2 };
  const events: FundEvent[] = [
    at({ name: "PolicyChanged", policy }),
    at({ name: "Contribution", member: A, amount: 100n }),
    at({ name: "ProposalCreated", id: 0n, proposer: A, recipient: C, amount: 40n, kind: 0 }),
    at({ name: "VoteCast", id: 0n, member: A, approve: true }),
    at({ name: "VoteCast", id: 0n, member: B, approve: true }),
    at({ name: "ProposalQueued", id: 0n, member: A, required: 2n, executableAt: 1_000n }),
    at({
      name: "ProposalExecuted",
      id: 0n,
      executor: B,
      recipient: C,
      amount: 40n,
      timestamp: 1_000n,
    }),
  ];
  const snapshot: FundSnapshot = {
    members: [A, B, C],
    threshold: 2n,
    policy,
    balance: 60n,
    totalContributions: 100n,
    contributions: new Map([
      [A.toLowerCase(), 100n],
      [B.toLowerCase(), 0n],
      [C.toLowerCase(), 0n],
    ]),
    proposals: [{ approvals: 2, rejections: 0, executed: true, kind: 0 }],
  };
  return { events, snapshot, policy };
}

test("a queued payout that waited its full timelock passes", () => {
  const { events, snapshot } = withTimelock();
  assert.deepEqual(failing(checkFund(snapshot, events)), []);
});

test("executing before the timelock ended is caught", () => {
  const { events, snapshot } = withTimelock();
  const early = events.map((event) =>
    event.name === "ProposalExecuted" ? { ...event, timestamp: 999n } : event,
  );
  assert.ok(failing(checkFund(snapshot, early)).includes("queue"));
});

test("executing without going through the queue is caught", () => {
  const { events, snapshot } = withTimelock();
  const skipped = events.filter((event) => event.name !== "ProposalQueued");
  assert.ok(failing(checkFund(snapshot, skipped)).includes("queue"));
});

test("queueing with fewer approvals than required is caught", () => {
  const { events, snapshot } = withTimelock();
  const thin = events.map((event) =>
    event.name === "ProposalQueued" ? { ...event, required: 3n } : event,
  );
  assert.ok(failing(checkFund(snapshot, thin)).includes("queue"));
});

test("executing a proposal that reached the veto limit is caught", () => {
  const { events, snapshot } = withTimelock();
  const vetoed = [
    ...events.slice(0, 6),
    whileWaiting({ name: "VetoCast", id: 0n, member: A, vetoes: 1n }, 1),
    whileWaiting({ name: "VetoCast", id: 0n, member: C, vetoes: 2n }, 2),
    ...events.slice(6),
  ];
  assert.ok(failing(checkFund(snapshot, vetoed)).includes("veto"));
});

test("one veto below the limit does not block execution", () => {
  const { events, snapshot } = withTimelock();
  const one = [
    ...events.slice(0, 6),
    whileWaiting({ name: "VetoCast", id: 0n, member: C, vetoes: 1n }),
    ...events.slice(6),
  ];
  assert.deepEqual(failing(checkFund(snapshot, one)), []);
});

test("executing a cancelled proposal is caught", () => {
  const { events, snapshot } = withTimelock();
  const cancelled = [
    ...events.slice(0, 6),
    whileWaiting({ name: "ProposalCancelled", id: 0n, proposer: A }),
    ...events.slice(6),
  ];
  assert.ok(failing(checkFund(snapshot, cancelled)).includes("cancel"));
});

test("a policy that differs from the logged one is caught", () => {
  const { events, snapshot, policy } = withTimelock();
  const drifted = { ...snapshot, policy: { ...policy, timelock: 60 } };
  assert.ok(failing(checkFund(drifted, events)).includes("policy-log"));
});

test("a policy change executed under the old rules is not judged by the new ones", () => {
  counter = 0;
  const before = { largeSpendBps: 0, largeThreshold: 0, timelock: 0, vetoThreshold: 0 };
  const after = { largeSpendBps: 3000, largeThreshold: 3, timelock: 3_600, vetoThreshold: 1 };
  const events: FundEvent[] = [
    at({ name: "PolicyChanged", policy: before }),
    at({ name: "Contribution", member: A, amount: 100n }),
    at({ name: "ProposalCreated", id: 0n, proposer: A, recipient: A, amount: 0n, kind: 4 }),
    at({ name: "VoteCast", id: 0n, member: A, approve: true }),
    at({ name: "VoteCast", id: 0n, member: B, approve: true }),
    // The contract emits the new policy before the execution event of the proposal that set it.
    { ...at({ name: "PolicyChanged", policy: after }), blockNumber: 6n, logIndex: 0 },
    {
      ...at({ name: "ProposalExecuted", id: 0n, executor: A, recipient: A, amount: 0n }),
      blockNumber: 6n,
      logIndex: 1,
    },
  ];
  const { snapshot } = honest();
  const checks = checkFund(
    {
      ...snapshot,
      policy: after,
      balance: 100n,
      totalContributions: 100n,
      proposals: [{ approvals: 2, rejections: 0, executed: true, kind: 4 }],
    },
    events,
  );
  assert.deepEqual(failing(checks), []);
});

/** Four members A-D. Everyone but C approves replacing C with X; it is queued and then executed. */
function withRecovery() {
  counter = 0;
  const events: FundEvent[] = [
    at({ name: "Contribution", member: C, amount: 40n }),
    at({ name: "ProposalCreated", id: 0n, proposer: A, recipient: C, amount: BigInt(X), kind: 5 }),
    at({ name: "VoteCast", id: 0n, member: A, approve: true }),
    at({ name: "VoteCast", id: 0n, member: B, approve: true }),
    at({ name: "VoteCast", id: 0n, member: D, approve: true }),
    at({ name: "ProposalQueued", id: 0n, member: A, required: 3n, executableAt: 3_000n }),
    {
      ...at({ name: "MemberReplaced", oldMember: C, newMember: X }),
      blockNumber: 7n,
      logIndex: 0,
    },
    {
      ...at({
        name: "ProposalExecuted",
        id: 0n,
        executor: A,
        recipient: C,
        amount: BigInt(X),
        timestamp: 3_000n,
      }),
      blockNumber: 7n,
      logIndex: 1,
    },
  ];
  const snapshot: FundSnapshot = {
    members: [A, B, X, D],
    threshold: 3n,
    balance: 40n,
    totalContributions: 40n,
    contributions: new Map([
      [A.toLowerCase(), 0n],
      [B.toLowerCase(), 0n],
      [X.toLowerCase(), 40n],
      [D.toLowerCase(), 0n],
    ]),
    proposals: [{ approvals: 3, rejections: 0, executed: true, kind: 5 }],
  };
  return { events, snapshot };
}

test("a wallet replacement approved by everyone else and queued passes", () => {
  const { events, snapshot } = withRecovery();
  assert.deepEqual(failing(checkFund(snapshot, events)), []);
});

test("a replacement without the other members' approvals is caught", () => {
  const { events, snapshot } = withRecovery();
  const thin = events.filter(
    (event) => !(event.name === "VoteCast" && event.member === D && event.id === 0n),
  );
  const proposals = [{ approvals: 2, rejections: 0, executed: true, kind: 5 }];
  assert.ok(failing(checkFund({ ...snapshot, proposals }, thin)).includes("recovery"));
});

test("a replacement that skipped the waiting queue is caught", () => {
  const { events, snapshot } = withRecovery();
  const skipped = events.filter((event) => event.name !== "ProposalQueued");
  assert.ok(failing(checkFund(snapshot, skipped)).includes("recovery"));
});

test("a replacement executed over the owner's veto is caught", () => {
  const { events, snapshot } = withRecovery();
  const vetoed = [
    ...events.slice(0, 6),
    { ...at({ name: "VetoCast", id: 0n, member: C, vetoes: 1n }), blockNumber: 6n, logIndex: 1 },
    ...events.slice(6),
  ] as FundEvent[];
  assert.ok(failing(checkFund(snapshot, vetoed)).includes("recovery"));
});

test("the contribution record follows the replaced wallet", () => {
  const { events, snapshot } = withRecovery();
  const contributions = new Map(snapshot.contributions).set(X.toLowerCase(), 0n);
  assert.ok(failing(checkFund({ ...snapshot, contributions }, events)).includes("contributions"));
});

test("evidence from a non-member or for a missing proposal is caught", () => {
  const { events, snapshot } = honest();
  const digest = `0x${"ab".repeat(32)}` as Hex;
  const fine = at({ name: "EvidenceAttached", id: 0n, member: A, digest, label: "Invoice" });
  assert.deepEqual(failing(checkFund(snapshot, [...events, fine])), []);
  const stranger = at({ name: "EvidenceAttached", id: 0n, member: X, digest, label: "Unknown" });
  assert.ok(failing(checkFund(snapshot, [...events, stranger])).includes("actors"));
  const missing = at({ name: "EvidenceAttached", id: 9n, member: A, digest, label: "Ma" });
  assert.ok(failing(checkFund(snapshot, [...events, missing])).includes("evidence"));
});
