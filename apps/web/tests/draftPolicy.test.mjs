import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_MEMBERS,
  SHARED_SIMPLE_POLICY,
  fitPolicy,
  minThreshold,
  policyError,
  policyPreset,
  sharedPolicyError,
  sharedPolicyPreset,
} from "@dfund/shared";
import { presetAt, presetPolicy } from "../src/draftPolicy.ts";

// 05-app SC-02: every suggested level is sized to the real number of members N, never to a fixed
// number. The draft stores which level its rules came from, and the page sizes it to N.
const all = ["simple", "balanced", "strict", "demo"];

test("Balanced for the real count: the spec example with N = 5", () => {
  // largeThreshold = min(5, max(3, ceil(10/3))) = 4; vetoThreshold = max(1, ceil(5/3)) = 2.
  assert.deepEqual(presetPolicy("balanced", "club", 5, sharedPolicyPreset), {
    largeSpendBps: 3000,
    largeThreshold: 4,
    timelock: 86400,
    vetoThreshold: 2,
  });
});

test("Balanced with 4 members needs 2 vetoes, not 1", () => {
  assert.equal(presetPolicy("balanced", "club", 4, sharedPolicyPreset).vetoThreshold, 2);
});

test("Strict with 5 members needs everyone for large payments", () => {
  const strict = presetPolicy("strict", "club", 5, sharedPolicyPreset);
  assert.equal(strict.largeThreshold, 5);
  assert.equal(strict.vetoThreshold, 2);
});

test("Simple does not depend on the member count", () => {
  assert.deepEqual(presetPolicy("simple", "friends", 7, sharedPolicyPreset), SHARED_SIMPLE_POLICY);
});

test("old funds (fallback mode) size their own levels the same way", () => {
  assert.deepEqual(presetPolicy("balanced", "club", 5, policyPreset), policyPreset("balanced", 5));
});

// SC-02: "Demo: wait 2 minutes" = the template's starting level with timelock = 120.
test("the demo choice of a Friends fund is Simple waiting 2 minutes", () => {
  assert.deepEqual(presetPolicy("demo", "friends", 3, sharedPolicyPreset), {
    ...SHARED_SIMPLE_POLICY,
    timelock: 120,
  });
});

test("the demo choice of a Club fund is Balanced for the real count, waiting 2 minutes", () => {
  assert.deepEqual(presetPolicy("demo", "club", 5, sharedPolicyPreset), {
    ...sharedPolicyPreset("balanced", 5),
    timelock: 120,
  });
});

// The editor's level buttons and fields give a policy; it keeps a level only when it is exactly
// that level for the current count. Anything else was set by hand and is not resized later.
test("a level button in the editor keeps the level", () => {
  const clicked = sharedPolicyPreset("strict", 5);
  assert.equal(presetAt(clicked, "club", 5, sharedPolicyPreset, all), "strict");
});

test("a hand edit, even one equal to a level for another count, is not a level", () => {
  // 4 members, veto lowered to 1: equal to Balanced for 3 members raised to threshold 3.
  const edited = { largeSpendBps: 3000, largeThreshold: 3, timelock: 86400, vetoThreshold: 1 };
  assert.equal(presetAt(edited, "club", 4, sharedPolicyPreset, all), null);
});

test("the demo level is recognised only where it is offered", () => {
  const demo = { ...SHARED_SIMPLE_POLICY, timelock: 120 };
  assert.equal(presetAt(demo, "friends", 3, sharedPolicyPreset, all), "demo");
  assert.equal(presetAt(demo, "friends", 3, sharedPolicyPreset, all.slice(0, 3)), null);
});

// What the page activates is fitPolicy(rules, N, M); the contract checks the same limits as
// sharedPolicyError, none of which depend on the member count.
test("every level stays valid for every member count and approval threshold", () => {
  for (const [preset, problem] of [
    [sharedPolicyPreset, sharedPolicyError],
    [policyPreset, policyError],
  ])
    for (const template of ["friends", "club"])
      for (const id of all)
        for (let members = 2; members <= MAX_MEMBERS; members++)
          for (let threshold = minThreshold(members); threshold <= members; threshold++) {
            const rules = fitPolicy(
              presetPolicy(id, template, members, preset),
              members,
              threshold,
            );
            assert.equal(problem(rules), null, `${id} ${template} ${members}/${threshold}`);
          }
});

test("rules set by hand stay valid when members join or leave", () => {
  const custom = [
    { largeSpendBps: 2500, largeThreshold: 3, timelock: 7200, vetoThreshold: 1 },
    { largeSpendBps: 0, largeThreshold: 0, timelock: 60, vetoThreshold: 0 },
    { largeSpendBps: 10_000, largeThreshold: 20, timelock: 14 * 86400, vetoThreshold: 20 },
  ];
  for (const rules of custom)
    for (let members = 2; members <= MAX_MEMBERS; members++)
      for (let threshold = minThreshold(members); threshold <= members; threshold++)
        assert.equal(sharedPolicyError(fitPolicy(rules, members, threshold)), null);
});
