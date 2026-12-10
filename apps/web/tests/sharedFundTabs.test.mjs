import assert from "node:assert/strict";
import { test } from "node:test";
import { accessAfterFailure, sharedFundTabs } from "../src/sharedFundTabs.ts";

// docs/plan-1112/05-app.md SC-03: Requests is hidden from outsiders only. Who is an outsider is the API's
// call (`requireFundMember`): not a member on-chain, and not a community member of the fund.
const ids = (template, canSeeRequests) =>
  sharedFundTabs(template, canSeeRequests).map(([id]) => id);

test("outsiders never see Requests", () => {
  assert.deepEqual(ids("club", false), ["overview", "history"]);
});

test("Requests stays hidden until the profile and the API's answer arrive, so it never flashes", () => {
  assert.deepEqual(ids(undefined, true), ["overview", "history"]);
  assert.deepEqual(ids(undefined, false), ["overview", "history"]);
});

test("Friends funds have no Requests tab, whoever looks", () => {
  assert.deepEqual(ids("friends", true), ["overview", "history"]);
});

test("anyone the API lets in sees Requests on a club fund, community members included", () => {
  assert.deepEqual(sharedFundTabs("club", true), [
    ["overview", "Overview"],
    ["requests", "Requests"],
    ["history", "Activity"],
  ]);
});

test("a 401 or 403 removes access; a network or server failure keeps the last answer", () => {
  const forbidden = Object.assign(new Error("You do not have access to this fund"), {
    status: 403,
  });
  const signedOut = Object.assign(new Error("Sign in to continue"), { status: 401 });
  const serverError = Object.assign(new Error("Internal"), { status: 500 });
  assert.equal(accessAfterFailure(forbidden, true), false);
  assert.equal(accessAfterFailure(signedOut, true), false);
  assert.equal(accessAfterFailure(new TypeError("Failed to fetch"), true), true);
  assert.equal(accessAfterFailure(new TypeError("Failed to fetch"), false), false);
  assert.equal(accessAfterFailure(serverError, true), true);
});
