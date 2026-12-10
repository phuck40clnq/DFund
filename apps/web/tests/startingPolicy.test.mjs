import assert from "node:assert/strict";
import { test } from "node:test";
import { SHARED_SIMPLE_POLICY, fundTemplates, policyPreset } from "@dfund/shared";
import { startingPolicy } from "../src/startingPolicy.ts";

// O14 (revised 9/12/2026): with "Balanced", a 3-person friends fund waits a day for every
// payment and one veto blocks it, so the Friends template starts on "Simple".
test("the Friends template starts on Simple", () => {
  assert.deepEqual(startingPolicy("friends"), SHARED_SIMPLE_POLICY);
});

test("the Club template starts on Balanced", () => {
  assert.deepEqual(startingPolicy("club"), policyPreset("balanced", 2));
});

test("every template has a starting policy", () => {
  for (const template of fundTemplates) assert.ok(startingPolicy(template));
});
