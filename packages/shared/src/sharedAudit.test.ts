import assert from "node:assert/strict";
import { test } from "node:test";
import type { Address, Hex } from "viem";
import {
  checkSharedFund,
  type SharedFundEvent,
  type SharedFundSnapshot,
  type SharedProposalRecord,
} from "./sharedAudit.js";

const A = "0x00000000000000000000000000000000000000a1" as Address;
const B = "0x00000000000000000000000000000000000000b2" as Address;
const C = "0x00000000000000000000000000000000000000c3" as Address;
const D = "0x00000000000000000000000000000000000000d4" as Address;
const R = "0x00000000000000000000000000000000000000e5" as Address;
const R2 = "0x00000000000000000000000000000000000000e6" as Address;
const X = "0x00000000000000000000000000000000000000f7" as Address;
const Y = "0x00000000000000000000000000000000000000f8" as Address;
const Z = "0x00000000000000000000000000000000000000f9" as Address;
const ZERO = "0x0000000000000000000000000000000000000000" as Address;
const WEEK = 604_800n;
const low = (value: string) => value.toLowerCase();

type Body = SharedFundEvent extends infer E
  ? E extends unknown
    ? Omit<E, keyof Position>
    : never
  : never;
type Position = { blockNumber: bigint; logIndex: number; transactionHash: Hex; timestamp?: bigint };

/** One transaction per call: its own block, its own hash, events in log order. */
function chain() {
  const events: SharedFundEvent[] = [];
  let block = 0n;
  const tx = (time: number, ...bodies: Body[]) => {
    block += 1n;
    bodies.forEach((body, logIndex) =>
      events.push({
        ...body,
        blockNumber: block,
        logIndex,
        transactionHash: `0x${block.toString(16).padStart(64, "0")}` as Hex,
        timestamp: BigInt(time),
      } as SharedFundEvent),
    );
  };
  return { events, tx };
}

/** An event placed by hand at `block`/`logIndex`, in a transaction of its own. */
const late = (block: bigint, logIndex: number, hashByte: string, time: number, body: Body) =>
  ({
    ...body,
    blockNumber: block,
    logIndex,
    transactionHash: `0x${hashByte.repeat(32)}` as Hex,
    timestamp: BigInt(time),
  }) as SharedFundEvent;

/**
 * 02-rules.md §10.1 in base units: A, B, C contribute 400/400/200, X donates 500, Y sends 10 directly.
 * #0 pays R 900 (pool 510 first, capital loses 390). C leaves with 122. #1 adds D, who contributes 100;
 * X donates 12. #2 is vetoed, #3 cancelled, #4 dissolves the fund (pool 12 to R2). A and B claim 244 each.
 */
function honest() {
  const { events, tx } = chain();
  const policy = { largeSpendBps: 0, largeThreshold: 0, timelock: 60, vetoThreshold: 1 };
  tx(1000, { name: "PolicyChanged", policy });
  tx(
    1010,
    { name: "Contributed", member: A, amount: 400n, shares: 400_000_000n },
    { name: "TokenIn", from: A, amount: 400n },
  );
  tx(
    1020,
    { name: "Contributed", member: B, amount: 400n, shares: 400_000_000n },
    { name: "TokenIn", from: B, amount: 400n },
  );
  tx(
    1030,
    { name: "Contributed", member: C, amount: 200n, shares: 200_000_000n },
    { name: "TokenIn", from: C, amount: 200n },
  );
  tx(1040, { name: "Donated", donor: X, amount: 500n }, { name: "TokenIn", from: X, amount: 500n });
  tx(1050, { name: "TokenIn", from: Y, amount: 10n });
  tx(1100, {
    name: "ProposalCreated",
    id: 0n,
    proposer: A,
    recipient: R,
    amount: 900n,
    deadline: 4700n,
    kind: 0,
    description: "Dinner",
  });
  tx(1110, { name: "VoteCast", id: 0n, member: A, approve: true });
  tx(
    1120,
    { name: "VoteCast", id: 0n, member: B, approve: true },
    { name: "ProposalApproved", id: 0n, executableAt: 1180n, executionDeadline: 1180n + WEEK },
  );
  tx(
    1200,
    { name: "ProposalExecuted", id: 0n, executor: Z, recipient: R, amount: 900n },
    { name: "TokenOut", to: R, amount: 900n },
  );
  tx(
    1300,
    { name: "MemberExited", member: C, reason: 0, sharesBurned: 200_000_000n, payout: 122n },
    { name: "EpochAdvanced", epoch: 1 },
    { name: "TokenOut", to: C, amount: 122n },
  );
  tx(1400, {
    name: "ProposalCreated",
    id: 1n,
    proposer: A,
    recipient: D,
    amount: 0n,
    deadline: 5000n,
    kind: 1,
    description: "Add D",
  });
  tx(1410, { name: "VoteCast", id: 1n, member: A, approve: true });
  tx(
    1420,
    { name: "VoteCast", id: 1n, member: B, approve: true },
    { name: "ProposalApproved", id: 1n, executableAt: 1480n, executionDeadline: 1480n + WEEK },
  );
  tx(
    1500,
    { name: "ProposalExecuted", id: 1n, executor: A, recipient: D, amount: 0n },
    { name: "MemberAdded", member: D },
    { name: "EpochAdvanced", epoch: 2 },
  );
  tx(
    1600,
    { name: "Contributed", member: D, amount: 100n, shares: 163_934_426n },
    { name: "TokenIn", from: D, amount: 100n },
  );
  tx(1650, { name: "Donated", donor: X, amount: 12n }, { name: "TokenIn", from: X, amount: 12n });
  tx(1700, {
    name: "ProposalCreated",
    id: 2n,
    proposer: B,
    recipient: R,
    amount: 50n,
    deadline: 5300n,
    kind: 0,
    description: "Snacks",
  });
  tx(1710, { name: "VoteCast", id: 2n, member: A, approve: true });
  tx(
    1720,
    { name: "VoteCast", id: 2n, member: D, approve: true },
    { name: "ProposalApproved", id: 2n, executableAt: 1780n, executionDeadline: 1780n + WEEK },
  );
  tx(1750, { name: "VetoCast", id: 2n, member: D, vetoes: 1n }, { name: "ProposalVetoed", id: 2n });
  tx(1800, {
    name: "ProposalCreated",
    id: 3n,
    proposer: A,
    recipient: ZERO,
    amount: 3n,
    deadline: 5400n,
    kind: 3,
    description: "Three votes",
  });
  tx(1810, { name: "ProposalCancelled", id: 3n, proposer: A });
  tx(1900, {
    name: "ProposalCreated",
    id: 4n,
    proposer: B,
    recipient: R2,
    amount: 0n,
    deadline: 5500n,
    kind: 6,
    description: "Close",
  });
  tx(1910, { name: "VoteCast", id: 4n, member: A, approve: true });
  tx(
    1920,
    { name: "VoteCast", id: 4n, member: B, approve: true },
    { name: "ProposalApproved", id: 4n, executableAt: 1980n, executionDeadline: 1980n + WEEK },
  );
  tx(
    2000,
    { name: "ProposalExecuted", id: 4n, executor: B, recipient: R2, amount: 12n },
    {
      name: "FundClosed",
      proposalId: 4n,
      balance: 600n,
      memberCapital: 588n,
      commonPoolRecipient: R2,
      commonPoolPaid: 12n,
    },
    { name: "EpochAdvanced", epoch: 3 },
    { name: "TokenOut", to: R2, amount: 12n },
  );
  tx(
    2100,
    { name: "MemberExited", member: A, reason: 2, sharesBurned: 400_000_000n, payout: 244n },
    { name: "TokenOut", to: A, amount: 244n },
  );
  tx(
    2200,
    { name: "MemberExited", member: B, reason: 2, sharesBurned: 400_000_000n, payout: 244n },
    { name: "TokenOut", to: B, amount: 244n },
  );

  const proposal = (fields: Partial<SharedProposalRecord>): SharedProposalRecord => ({
    proposer: A,
    recipient: R,
    amount: 0n,
    deadline: 0n,
    approvals: 0,
    rejections: 0,
    executed: false,
    kind: 0,
    epoch: 0,
    executableAt: 0n,
    vetoes: 0,
    cancelled: false,
    description: "",
    required: 2,
    approvedAt: 0n,
    executionDeadline: 0n,
    isVetoed: false,
    ...fields,
  });
  const snapshot: SharedFundSnapshot = {
    members: [D],
    threshold: 2n,
    initialThreshold: 2n,
    founders: [A, B, C],
    policy,
    epoch: 3,
    closed: true,
    votingDuration: 3600n,
    balance: 100n,
    memberCapital: 100n,
    totalShares: 163_934_426n,
    totalContributed: 1100n,
    totalDonated: 512n,
    totalPaidOut: 912n,
    totalExitPaid: 610n,
    sharesOf: new Map([
      [low(A), 0n],
      [low(B), 0n],
      [low(C), 0n],
      [low(D), 163_934_426n],
    ]),
    contributedBy: new Map([
      [low(A), 400n],
      [low(B), 400n],
      [low(C), 200n],
      [low(D), 100n],
    ]),
    proposals: [
      proposal({
        amount: 900n,
        deadline: 4700n,
        approvals: 2,
        executed: true,
        executableAt: 1180n,
        description: "Dinner",
        approvedAt: 1120n,
        executionDeadline: 1180n + WEEK,
      }),
      proposal({
        recipient: D,
        deadline: 5000n,
        approvals: 2,
        executed: true,
        kind: 1,
        epoch: 1,
        executableAt: 1480n,
        description: "Add D",
        approvedAt: 1420n,
        executionDeadline: 1480n + WEEK,
      }),
      proposal({
        proposer: B,
        amount: 50n,
        deadline: 5300n,
        approvals: 2,
        epoch: 2,
        executableAt: 1780n,
        vetoes: 1,
        description: "Snacks",
        approvedAt: 1720n,
        executionDeadline: 1780n + WEEK,
        isVetoed: true,
      }),
      proposal({
        recipient: ZERO,
        amount: 3n,
        deadline: 5400n,
        kind: 3,
        epoch: 2,
        cancelled: true,
        description: "Three votes",
      }),
      proposal({
        proposer: B,
        recipient: R2,
        amount: 12n,
        deadline: 5500n,
        approvals: 2,
        executed: true,
        kind: 6,
        epoch: 2,
        executableAt: 1980n,
        description: "Close",
        approvedAt: 1920n,
        executionDeadline: 1980n + WEEK,
      }),
    ],
  };
  return { events, snapshot };
}

const failing = (snapshot: SharedFundSnapshot, events: readonly SharedFundEvent[]) =>
  checkSharedFund(snapshot, events)
    .filter((check) => !check.ok)
    .map((check) => check.id);

/** Replaces the first event matching `match` with `next` (or removes it when `next` is null). */
function edit(
  events: SharedFundEvent[],
  match: (event: SharedFundEvent) => boolean,
  next: ((event: SharedFundEvent) => SharedFundEvent) | null,
) {
  const index = events.findIndex(match);
  assert.ok(index >= 0, "fixture event not found");
  const event = events[index] as SharedFundEvent;
  if (next) events[index] = next(event);
  else events.splice(index, 1);
  return events;
}
const named =
  <N extends SharedFundEvent["name"]>(
    name: N,
    test: (event: Extract<SharedFundEvent, { name: N }>) => boolean = () => true,
  ) =>
  (event: SharedFundEvent) =>
    event.name === name && test(event as Extract<SharedFundEvent, { name: N }>);
function withProposal(
  snapshot: SharedFundSnapshot,
  index: number,
  fields: Partial<SharedProposalRecord>,
): SharedFundSnapshot {
  return {
    ...snapshot,
    proposals: snapshot.proposals.map((item, i) => (i === index ? { ...item, ...fields } : item)),
  };
}

// ---------------------------------------------------------------- failure cases

test("a vote by a non-member fails the actor check", () => {
  const { events, snapshot } = honest();
  edit(
    events,
    named("VoteCast", (e) => e.id === 0n && e.member === A),
    (e) => ({ ...e, member: X }) as SharedFundEvent,
  );
  assert.ok(failing(snapshot, events).includes("actors"));
});

test("a second vote by the same member fails the one-vote check", () => {
  const { events, snapshot } = honest();
  edit(
    events,
    named("VoteCast", (e) => e.id === 0n && e.member === B),
    (e) => ({ ...e, member: A }) as SharedFundEvent,
  );
  assert.ok(failing(snapshot, events).includes("one-vote"));
});

test("a vote after the voting deadline fails the one-vote check", () => {
  const { events, snapshot } = honest();
  edit(
    events,
    named("VoteCast", (e) => e.id === 0n && e.member === A),
    (e) => ({ ...e, timestamp: 4700n }) as SharedFundEvent,
  );
  assert.ok(failing(snapshot, events).includes("one-vote"));
});

test("an execution before the waiting period ends fails the waiting check", () => {
  const { events, snapshot } = honest();
  edit(
    events,
    named("ProposalExecuted", (e) => e.id === 0n),
    (e) => ({ ...e, timestamp: 1179n }) as SharedFundEvent,
  );
  edit(
    events,
    named("TokenOut", (e) => e.to === R && e.amount === 900n),
    (e) => ({ ...e, timestamp: 1179n }) as SharedFundEvent,
  );
  assert.ok(failing(snapshot, events).includes("waiting"));
});

test("an execution after the execution deadline fails the waiting check", () => {
  const { events, snapshot } = honest();
  edit(
    events,
    named("ProposalExecuted", (e) => e.id === 0n),
    (e) => ({ ...e, timestamp: 1180n + WEEK }) as SharedFundEvent,
  );
  assert.ok(failing(snapshot, events).includes("waiting"));
});

test("a waiting period shorter than the fund's rule fails the waiting check", () => {
  const { events, snapshot } = honest();
  edit(
    events,
    named("ProposalApproved", (e) => e.id === 0n),
    (e) => ({ ...e, executableAt: 1130n, executionDeadline: 1130n + WEEK }) as SharedFundEvent,
  );
  const fixed = withProposal(snapshot, 0, { executableAt: 1130n, executionDeadline: 1130n + WEEK });
  assert.ok(failing(fixed, events).includes("waiting"));
});

test("an execution without an approval event fails the approved check", () => {
  const { events, snapshot } = honest();
  edit(
    events,
    named("ProposalApproved", (e) => e.id === 0n),
    null,
  );
  assert.ok(failing(snapshot, events).includes("approved"));
});

test("an approval before enough votes fails the approved check", () => {
  const { events, snapshot } = honest();
  edit(
    events,
    named("VoteCast", (e) => e.id === 0n && e.member === A),
    null,
  );
  assert.ok(failing(snapshot, events).includes("approved"));
});

test("a member added without a matching execution fails the approved check", () => {
  const { events, snapshot } = honest();
  edit(events, named("MemberAdded"), (e) => ({ ...e, member: Y }) as SharedFundEvent);
  assert.ok(failing(snapshot, events).includes("approved"));
});

test("a second execution of the same proposal fails the executed-once check", () => {
  const { events, snapshot } = honest();
  const first = events.find(named("ProposalExecuted", (e) => e.id === 1n)) as SharedFundEvent;
  events.push({
    ...first,
    blockNumber: 1000n,
    timestamp: 9000n,
    transactionHash: `0x${"ab".repeat(32)}` as Hex,
  });
  assert.ok(failing(snapshot, events).includes("executed-once"));
});

test("a vetoed proposal that executes fails the veto check", () => {
  const { events, snapshot } = honest();
  events.push(
    late(21n, 10, "cd", 1790, {
      name: "ProposalExecuted",
      id: 2n,
      executor: Z,
      recipient: R,
      amount: 50n,
    }),
    late(21n, 11, "cd", 1790, { name: "TokenOut", to: R, amount: 50n }),
  );
  assert.ok(failing(snapshot, events).includes("veto"));
});

test("a second veto by the same member fails the veto check", () => {
  const { events, snapshot } = honest();
  const veto = events.find(named("VetoCast")) as SharedFundEvent;
  events.push({ ...veto, logIndex: 5 });
  assert.ok(failing(snapshot, events).includes("veto"));
});

test("a veto outside the waiting period fails the veto check", () => {
  const { events, snapshot } = honest();
  edit(events, named("VetoCast"), (e) => ({ ...e, timestamp: 1790n }) as SharedFundEvent);
  assert.ok(failing(snapshot, events).includes("veto"));
});

test("a cancellation by someone else fails the cancel check", () => {
  const { events, snapshot } = honest();
  edit(events, named("ProposalCancelled"), (e) => ({ ...e, proposer: B }) as SharedFundEvent);
  assert.ok(failing(snapshot, events).includes("cancel"));
});

test("an execution after a member change superseded the proposal fails the epoch check", () => {
  const { events, snapshot } = honest();
  // #0 executes after C left (epoch 1), though it was created in epoch 0.
  const execution = events.findIndex(named("ProposalExecuted", (e) => e.id === 0n));
  const [executed, paid] = events.splice(execution, 2) as [SharedFundEvent, SharedFundEvent];
  const leftAt = events.findIndex(named("TokenOut", (e) => e.to === C));
  events.splice(
    leftAt + 1,
    0,
    { ...executed, blockNumber: 11n, logIndex: 5, timestamp: 1350n },
    { ...paid, blockNumber: 11n, logIndex: 6 },
  );
  assert.ok(failing(snapshot, events).includes("epoch"));
});

test("a member leaving without advancing the epoch fails the epoch check", () => {
  const { events, snapshot } = honest();
  edit(
    events,
    named("EpochAdvanced", (e) => e.epoch === 1),
    null,
  );
  assert.ok(failing({ ...snapshot, epoch: 2 }, events).includes("epoch"));
});

test("an exit paid more than the member's share fails the fair-share check", () => {
  const { events, snapshot } = honest();
  edit(
    events,
    named("MemberExited", (e) => e.member === C),
    (e) => ({ ...e, payout: 150n }) as SharedFundEvent,
  );
  edit(
    events,
    named("TokenOut", (e) => e.to === C),
    (e) => ({ ...e, amount: 150n }) as SharedFundEvent,
  );
  assert.ok(failing(snapshot, events).includes("fair-share"));
});

test("a contribution minting too many units fails the fair-share check", () => {
  const { events, snapshot } = honest();
  edit(
    events,
    named("Contributed", (e) => e.member === D),
    (e) => ({ ...e, shares: 200_000_000n }) as SharedFundEvent,
  );
  assert.ok(failing(snapshot, events).includes("fair-share"));
});

test("member capital that does not match the replay fails the capital check", () => {
  const { events, snapshot } = honest();
  // A payment that took member capital while donations were available would leave less capital.
  assert.ok(failing({ ...snapshot, memberCapital: 90n }, events).includes("capital"));
});

test("member capital above the balance fails the capital check", () => {
  const { events, snapshot } = honest();
  assert.ok(
    failing({ ...snapshot, memberCapital: 101n, balance: 100n }, events).includes("capital"),
  );
});

test("tokens leaving without a payout event fail the outflow check", () => {
  const { events, snapshot } = honest();
  events.push(late(99n, 0, "ef", 2300, { name: "TokenOut", to: X, amount: 5n }));
  assert.ok(failing({ ...snapshot, balance: 95n }, events).includes("outflows"));
});

test("a contribution that brought in no tokens fails the inflow check", () => {
  const { events, snapshot } = honest();
  edit(
    events,
    named("TokenIn", (e) => e.from === A),
    null,
  );
  assert.ok(failing(snapshot, events).includes("inflows"));
});

test("a balance that differs from the token flows fails the balance check", () => {
  const { events, snapshot } = honest();
  assert.ok(failing({ ...snapshot, balance: 99n }, events).includes("balance"));
});

test("contract totals that differ from the events fail the totals check", () => {
  const { events, snapshot } = honest();
  assert.ok(failing({ ...snapshot, totalDonated: 500n }, events).includes("totals"));
  assert.ok(failing({ ...snapshot, totalExitPaid: 600n }, events).includes("totals"));
});

test("a contribution record that differs from its events fails the contributions check", () => {
  const { events, snapshot } = honest();
  const contributedBy = new Map(snapshot.contributedBy).set(low(C), 0n);
  assert.ok(failing({ ...snapshot, contributedBy }, events).includes("contributions"));
});

test("ownership units that differ from their events fail the shares check", () => {
  const { events, snapshot } = honest();
  const sharesOf = new Map(snapshot.sharesOf).set(low(D), 1n);
  assert.ok(failing({ ...snapshot, sharesOf }, events).includes("shares"));
  const leftOver = new Map(snapshot.sharesOf).set(low(C), 5n);
  assert.ok(failing({ ...snapshot, sharesOf: leftOver }, events).includes("shares"));
});

test("vote totals that differ from vote events fail the tally check", () => {
  const { events, snapshot } = honest();
  assert.ok(failing(withProposal(snapshot, 0, { approvals: 3 }), events).includes("tally"));
});

test("a proposal changed after creation fails the content check", () => {
  const { events, snapshot } = honest();
  assert.ok(failing(withProposal(snapshot, 0, { recipient: X }), events).includes("content"));
  assert.ok(failing(withProposal(snapshot, 2, { amount: 5000n }), events).includes("content"));
});

test("a proposal created without its creation event fails the proposals check", () => {
  const { events, snapshot } = honest();
  const extra = { ...(snapshot.proposals[3] as SharedProposalRecord) };
  assert.ok(
    failing({ ...snapshot, proposals: [...snapshot.proposals, extra] }, events).includes(
      "proposals",
    ),
  );
});

test("a proposal needing fewer approvals than the rules say fails the required check", () => {
  const { events, snapshot } = honest();
  assert.ok(failing(withProposal(snapshot, 2, { required: 1 }), events).includes("required"));
});

test("a threshold that is not a strict majority fails the threshold check", () => {
  const { events, snapshot } = honest();
  const open = { ...snapshot, closed: false, members: [A, B, D] as Address[], threshold: 1n };
  assert.ok(failing(open, events).includes("threshold"));
});

test("a threshold left above the member count after an exit fails the threshold check", () => {
  const { events, snapshot } = honest();
  // 3 of 3 when C leaves: the contract must clamp to 2 of 2 (R-14); without a ThresholdChanged it stays 3.
  const proposals = snapshot.proposals.map((item, i) =>
    i === 0 ? { ...item, required: 3 } : item,
  );
  const failed = failing({ ...snapshot, initialThreshold: 3n, threshold: 3n, proposals }, events);
  assert.ok(failed.includes("threshold"), failed.join());
});

test("a policy that differs from the latest policy event fails the rules check", () => {
  const { events, snapshot } = honest();
  const policy = { ...snapshot.policy, timelock: 120 };
  assert.ok(failing({ ...snapshot, policy }, events).includes("rules-log"));
});

test("dissolution paying someone other than the voted recipient fails the closed check", () => {
  const { events, snapshot } = honest();
  edit(events, named("FundClosed"), (e) => ({ ...e, commonPoolRecipient: X }) as SharedFundEvent);
  assert.ok(failing(snapshot, events).includes("closed"));
});

test("a donation after dissolution fails the closed check", () => {
  const { events, snapshot } = honest();
  events.push(
    late(99n, 0, "aa", 2300, { name: "Donated", donor: X, amount: 1n }),
    late(99n, 1, "aa", 2300, { name: "TokenIn", from: X, amount: 1n }),
  );
  assert.ok(failing({ ...snapshot, balance: 101n, totalDonated: 513n }, events).includes("closed"));
});

test("a contract that says it is open after a FundClosed event fails the closed check", () => {
  const { events, snapshot } = honest();
  assert.ok(
    failing({ ...snapshot, closed: false, members: [A, B, D] as Address[] }, events).includes(
      "closed",
    ),
  );
});

test("founding members that the events do not lead back to fail the roster check", () => {
  const { events, snapshot } = honest();
  assert.ok(failing({ ...snapshot, founders: [A, B, X] }, events).includes("roster"));
  assert.ok(failing({ ...snapshot, founders: [A, B] }, events).includes("roster"));
});

// ---------------------------------------------------------------- honest histories

test("an honest history passes every check", () => {
  const { events, snapshot } = honest();
  const checks = checkSharedFund(snapshot, events);
  assert.deepEqual(
    checks.filter((check) => !check.ok).map((check) => `${check.id}: ${check.detail}`),
    [],
  );
  assert.ok(checks.length >= 20, `only ${checks.length} checks`);
});

test("event order in the input does not matter", () => {
  const { events, snapshot } = honest();
  assert.deepEqual(failing(snapshot, [...events].reverse()), []);
});

test("tokens sent straight to the fund are reported as common pool, not as a failure", () => {
  const { events, snapshot } = honest();
  const balance = checkSharedFund(snapshot, events).find((check) => check.id === "balance");
  assert.ok(balance?.ok);
  assert.match(balance?.detail ?? "", /10 base units sent directly/);
});

test("without the initial threshold the required check falls back to majority bounds", () => {
  const { events, snapshot } = honest();
  const unknown = { ...snapshot, initialThreshold: undefined, founders: undefined };
  assert.deepEqual(failing(unknown, events), []);
  assert.ok(failing(withProposal(unknown, 0, { required: 1 }), events).includes("required"));
});
