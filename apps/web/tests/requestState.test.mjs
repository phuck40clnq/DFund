import assert from "node:assert/strict";
import { test } from "node:test";
import { ProposalState } from "@dfund/shared";
import { SharedState } from "../src/sharedState.ts";
import { proposalExecuted, requestsInView } from "../src/requestState.ts";

// GET /requests/:id returns `fundKind` because the two contracts number their states differently
// (03-contract §4.1): SharedFund has Executable = 4 and Executed = 5; the old fund has Executed = 4.
// The author may report the outcome only once the payment has executed (the server checks the same).

test("SharedFund: an executed payment (5) opens the outcome report", () => {
  assert.equal(proposalExecuted("shared", SharedState.Executed), true);
});

test("SharedFund: a payment that is only executable (4) does not", () => {
  assert.equal(proposalExecuted("shared", SharedState.Executable), false);
});

test("old fund: its own Executed (4) opens the outcome report, Approved does not", () => {
  assert.equal(proposalExecuted("legacy", ProposalState.Executed), true);
  assert.equal(proposalExecuted("legacy", ProposalState.Approved), false);
});

test("a request without an on-chain proposal has no outcome to report", () => {
  assert.equal(proposalExecuted("shared", null), false);
  assert.equal(proposalExecuted("legacy", null), false);
});

// B7: both views of the Requests tab.
const requests = [
  { id: "draft", proposal_id: null },
  { id: "linked", proposal_id: "3" },
];

test("all requests: the tab shows requests with and without an on-chain proposal", () => {
  assert.deepEqual(
    requestsInView(requests, false).map(({ id }) => id),
    ["draft", "linked"],
  );
});

test("on-chain only: the tab shows only requests linked to a proposal", () => {
  assert.deepEqual(
    requestsInView(requests, true).map(({ id }) => id),
    ["linked"],
  );
});
