import assert from "node:assert/strict";
import { test } from "node:test";
import {
  accessAfterFailure,
  profileAfterRefresh,
  requestsAccessOnLoad,
  requestsOnChainOnly,
  sharedFundTabs,
  toggledRequestsView,
} from "../src/sharedFundTabs.ts";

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

// B7: the Requests tab's "On-chain" button must filter. The view lives in the URL, as the old fund
// page keeps `tab=proposals`, so a reload or a shared link keeps it.
test("the Requests tab shows every request unless the URL asks for on-chain only", () => {
  assert.equal(requestsOnChainOnly(new URLSearchParams("tab=requests")), false);
  assert.equal(requestsOnChainOnly(new URLSearchParams("tab=requests&view=onchain")), true);
});

test("the On-chain button switches the view, and pressing it again switches back", () => {
  const onChain = toggledRequestsView(false);
  assert.deepEqual(onChain, { tab: "requests", view: "onchain" });
  assert.equal(requestsOnChainOnly(new URLSearchParams(onChain)), true);
  const all = toggledRequestsView(true);
  assert.deepEqual(all, { tab: "requests" });
  assert.equal(requestsOnChainOnly(new URLSearchParams(all)), false);
});

// Flicker: the tab must not appear late for a member, nor vanish when one refresh fails.
test("an on-chain member sees Requests as soon as the fund loads, before the API answers", () => {
  assert.equal(requestsAccessOnLoad(true, false), true);
  assert.deepEqual(ids("club", requestsAccessOnLoad(true, false)), [
    "overview",
    "requests",
    "history",
  ]);
});

test("anyone else keeps the last answer until the API replies", () => {
  assert.equal(requestsAccessOnLoad(false, false), false);
  assert.equal(requestsAccessOnLoad(false, true), true);
});

test("a failed profile read keeps the last profile, so the club tab stays", () => {
  const club = { template: "club" };
  assert.equal(profileAfterRefresh(null, club), club);
  assert.deepEqual(ids(profileAfterRefresh(null, club)?.template, true), [
    "overview",
    "requests",
    "history",
  ]);
  const fresh = { template: "club", name: "new" };
  assert.equal(profileAfterRefresh(fresh, club), fresh);
  assert.equal(profileAfterRefresh(null, null), null);
});
