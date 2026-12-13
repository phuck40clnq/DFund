import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeErrorResult, decodeErrorResult } from "viem";
import { contractErrorAbi, fundAbi } from "./abi.js";
import {
  NO_POLICY,
  SHARED_SIMPLE_POLICY,
  ProposalKind,
  RECOVERY_DELAY,
  clampThreshold,
  describePolicy,
  formatDuration,
  counted,
  formatToken,
  isValidThreshold,
  minThreshold,
  packPolicy,
  parseTokenAmount,
  policyError,
  policyPreset,
  policyPresetLabels,
  requiredApprovals,
  samePolicy,
  sharedPolicyPresetLabels,
  shortAddress,
  unpackPolicy,
  waitFor,
} from "./format.js";

test("token amounts round-trip without floating point", () => {
  assert.equal(parseTokenAmount("100"), 100_000_000n);
  assert.equal(parseTokenAmount("0.000001"), 1n);
  assert.equal(parseTokenAmount(" 12,5 "), 12_500_000n);
  assert.equal(formatToken(12_500_000n), "$12.5");
  assert.equal(formatToken(0n), "$0");
  assert.equal(formatToken(-12_500_000n), "-$12.5");
});

test("malformed or non-positive amounts are rejected", () => {
  for (const value of ["", "abc", "1e2", "-5", "0", "0.0000001", "1.2.3"]) {
    assert.throws(() => parseTokenAmount(value), Error, value);
  }
});

test("threshold is always a strict majority", () => {
  assert.deepEqual([2, 3, 4, 5, 20].map(minThreshold), [2, 2, 3, 3, 11]);
  assert.equal(isValidThreshold(2, 4), false);
  assert.equal(isValidThreshold(3, 4), true);
  assert.equal(isValidThreshold(5, 4), false);
  assert.equal(isValidThreshold(2.5, 3), false);
});

test("a saved threshold is lifted when more members join", () => {
  assert.equal(clampThreshold(2, 3), 2);
  assert.equal(clampThreshold(2, 5), 3);
  assert.equal(clampThreshold(5, 3), 3);
});

test("display helpers", () => {
  assert.equal(shortAddress("0x70997970C51812dc3A010C7d01b50e0d17dc79C8"), "0x7099…79C8");
  assert.equal(formatDuration(7 * 86400), "7 days");
  assert.equal(formatDuration(3600), "1 hour");
});

test("contract errors decode by name", () => {
  const data = encodeErrorResult({ abi: contractErrorAbi, errorName: "NotApprover" });
  assert.equal(decodeErrorResult({ abi: contractErrorAbi, data }).errorName, "NotApprover");
  assert.ok(fundAbi.some((item) => item.type === "event" && item.name === "ProposalExecuted"));
});

test("policies validate the same way the contract does", () => {
  assert.equal(policyError(NO_POLICY), null);
  assert.equal(policyError(policyPreset("balanced", 5)), null);
  assert.equal(policyError(policyPreset("strict", 5)), null);
  const bad = [
    { ...NO_POLICY, largeSpendBps: 10_001, largeThreshold: 3 },
    { ...NO_POLICY, largeSpendBps: 3000 },
    { ...NO_POLICY, largeThreshold: 3 },
    { ...NO_POLICY, largeSpendBps: 3000, largeThreshold: 21 },
    { ...NO_POLICY, timelock: 30 },
    { ...NO_POLICY, timelock: 15 * 86400 },
    { ...NO_POLICY, vetoThreshold: 1 },
    { ...NO_POLICY, timelock: 3600, vetoThreshold: 21 },
    { ...NO_POLICY, timelock: 3600.5 },
  ];
  for (const policy of bad) assert.notEqual(policyError(policy), null, JSON.stringify(policy));
});

test("a policy survives packing into a proposal value", () => {
  const policy = { largeSpendBps: 3000, largeThreshold: 4, timelock: 86_400, vetoThreshold: 2 };
  assert.deepEqual(unpackPolicy(packPolicy(policy)), policy);
  assert.equal(samePolicy(unpackPolicy(packPolicy(policy)), policy), true);
  assert.equal(packPolicy(NO_POLICY), 0n);
});

test("required approvals follow the spend tier", () => {
  const policy = { largeSpendBps: 3000, largeThreshold: 4, timelock: 0, vetoThreshold: 0 };
  const balance = 100n;
  assert.equal(requiredApprovals(policy, 3, 5, { amount: 30n, balance }), 3);
  assert.equal(requiredApprovals(policy, 3, 5, { amount: 31n, balance }), 4);
  assert.equal(requiredApprovals(policy, 3, 5, null), 4);
  assert.equal(requiredApprovals(policy, 3, 3, { amount: 99n, balance }), 3);
  assert.equal(requiredApprovals(NO_POLICY, 3, 5, { amount: 99n, balance }), 3);
});

test("presets scale with the number of members", () => {
  assert.deepEqual(policyPreset("balanced", 3), {
    largeSpendBps: 3000,
    largeThreshold: 2,
    timelock: 86_400,
    vetoThreshold: 1,
  });
  assert.equal(policyPreset("balanced", 6).largeThreshold, 4);
  assert.equal(policyPreset("strict", 6).largeThreshold, 6);
  assert.deepEqual(policyPreset("simple", 6), NO_POLICY);
  assert.ok(describePolicy(policyPreset("balanced", 5), 5, 3).length >= 4);
});

test("a signed vote is described by the same typed data the contract hashes", async () => {
  const { privateKeyToAccount } = await import("viem/accounts");
  const { verifyTypedData } = await import("viem");
  const { voteTypedData } = await import("./abi.js");
  const account = privateKeyToAccount(`0x${"11".repeat(32)}`);
  const fund = "0x00000000000000000000000000000000000000a1" as const;
  const typed = voteTypedData(fund, 31337, 3n, true, account.address);
  const signature = await account.signTypedData(typed);
  assert.equal(await verifyTypedData({ address: account.address, signature, ...typed }), true);
  const flipped = voteTypedData(fund, 31337, 3n, false, account.address);
  assert.equal(await verifyTypedData({ address: account.address, signature, ...flipped }), false);
});

test("a member replacement always waits at least the recovery delay", () => {
  assert.equal(waitFor(NO_POLICY, ProposalKind.Spend), 0);
  assert.equal(waitFor(NO_POLICY, ProposalKind.ReplaceMember), RECOVERY_DELAY);
  const slow = { ...NO_POLICY, timelock: 7 * 86400 };
  assert.equal(waitFor(slow, ProposalKind.ReplaceMember), 7 * 86400);
  assert.equal(waitFor(slow, ProposalKind.Spend), 7 * 86400);
});

// A SharedFund always waits (03-contract §2.3): its "Simple" waits 1 hour, so its hint must not
// promise immediate execution. Old funds really execute at once, so their hint stays.
test("the SharedFund Simple hint states the real wait; the old-fund hint is unchanged", () => {
  const shared = sharedPolicyPresetLabels.simple.hint;
  assert.match(shared, new RegExp(formatDuration(SHARED_SIMPLE_POLICY.timelock)));
  assert.doesNotMatch(shared, /as soon as|immediately/i);
  assert.equal(
    policyPresetLabels.simple.hint,
    "Execute as soon as enough approvals are received. Best for small, trusted groups.",
  );
  assert.deepEqual(sharedPolicyPresetLabels.balanced, policyPresetLabels.balanced);
  assert.deepEqual(sharedPolicyPresetLabels.strict, policyPresetLabels.strict);
});

test("counted() picks the singular for exactly one", () => {
  assert.equal(counted(1, "proposal"), "1 proposal");
  assert.equal(counted(0, "proposal"), "0 proposals");
  assert.equal(counted(2, "veto", "vetoes"), "2 vetoes");
  assert.equal(counted(1, "veto", "vetoes"), "1 veto");
});
