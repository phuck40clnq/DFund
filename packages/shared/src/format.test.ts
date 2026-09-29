import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeErrorResult, decodeErrorResult } from "viem";
import { contractErrorAbi, fundAbi } from "./abi.js";
import {
  clampThreshold,
  formatDuration,
  formatToken,
  isValidThreshold,
  minThreshold,
  parseTokenAmount,
  shortAddress,
} from "./format.js";

test("token amounts round-trip without floating point", () => {
  assert.equal(parseTokenAmount("100"), 100_000_000n);
  assert.equal(parseTokenAmount("0.000001"), 1n);
  assert.equal(parseTokenAmount(" 12,5 "), 12_500_000n);
  assert.equal(formatToken(12_500_000n), "12.5 tUSD");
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
  assert.equal(formatDuration(7 * 86400), "7 ngày");
  assert.equal(formatDuration(3600), "1 giờ");
});

test("contract errors decode by name", () => {
  const data = encodeErrorResult({ abi: contractErrorAbi, errorName: "NotApprover" });
  assert.equal(decodeErrorResult({ abi: contractErrorAbi, data }).errorName, "NotApprover");
  assert.ok(fundAbi.some((item) => item.type === "event" && item.name === "ProposalExecuted"));
});
