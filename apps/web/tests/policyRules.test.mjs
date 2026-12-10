import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_MEMBERS,
  MIN_TIMELOCK,
  NO_POLICY,
  policyError,
  policyPresetLabels,
  sharedPolicyPresetLabels,
} from "@dfund/shared";
import { policyPresetIds, policyRules } from "../src/policyRules.ts";

// docs/plan-1112/03-contract.md §2.3: a SharedFund refuses timelock < 60, and its "Simple" waits 1 hour.
const shared = policyRules(true);
const old = policyRules(false);

test("SharedFund rules reject a policy that does not wait", () => {
  assert.notEqual(shared.problem(NO_POLICY), null);
  assert.notEqual(shared.problem({ ...NO_POLICY, timelock: 59 }), null);
});

test("the SharedFund Simple button gives a policy the SharedFund accepts", () => {
  assert.deepEqual(shared.preset("simple", 3), {
    largeSpendBps: 0,
    largeThreshold: 0,
    timelock: 3600,
    vetoThreshold: 0,
  });
  assert.equal(shared.problem(shared.preset("simple", 3)), null);
});

test("every SharedFund preset passes the SharedFund check for 2 to 20 members", () => {
  for (const id of policyPresetIds)
    for (let members = 2; members <= MAX_MEMBERS; members++)
      assert.equal(shared.problem(shared.preset(id, members)), null, `${id} with ${members}`);
});

test("old funds keep their rules: Simple executes at once and passes the old check", () => {
  assert.deepEqual(old.preset("simple", 3), NO_POLICY);
  assert.equal(old.problem(NO_POLICY), null);
  assert.equal(old.problem, policyError);
});

test("the Simple hint matches the fund: a SharedFund waits 1 hour, an old fund runs at once", () => {
  assert.equal(shared.labels, sharedPolicyPresetLabels);
  assert.match(shared.labels.simple.hint, /wait 1 hour/);
  assert.equal(old.labels, policyPresetLabels);
  assert.match(old.labels.simple.hint, /^Execute as soon as/);
});

test("a SharedFund's waiting periods never offer None, and each one passes its check", () => {
  assert.equal(shared.waits.includes(0), false);
  for (const timelock of shared.waits) {
    assert.ok(timelock >= MIN_TIMELOCK, `${timelock}`);
    assert.equal(shared.problem({ ...NO_POLICY, timelock }), null, `${timelock}`);
  }
});

test("an old fund still offers None, since its Simple runs at once", () => {
  assert.equal(old.waits[0], 0);
  for (const timelock of old.waits) assert.equal(old.problem({ ...NO_POLICY, timelock }), null);
});
