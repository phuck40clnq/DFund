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
  assert.match(checks.find((check) => check.id === "balance")?.detail ?? "", /chuyển thẳng/);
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
