import assert from "node:assert/strict";
import test from "node:test";
import { attentionLead } from "../src/attention.ts";

const task = (action, tone = "amber", to = `/fund/0x1/proposal/${action.length}`) => ({
  to,
  fundName: "Club",
  title: "#1 · Books",
  action,
  tone,
});

test("no task hides the bar", () => {
  assert.equal(attentionLead([]), null);
});

test("a veto warning comes before a missing vote", () => {
  const vote = task("Your vote is needed");
  const veto = task("Veto the replacement if you did not request it", "red");
  assert.deepEqual(attentionLead([vote, veto]), { first: veto, more: 1 });
});

test("a missing vote comes before requests and ready payments", () => {
  const review = task("Review this funding request", "amber", "/requests/1");
  const ready = task("Waiting period ended: ready to execute", "green");
  const vote = task("Approved: ready to queue · Your vote is needed");
  assert.deepEqual(attentionLead([review, ready, vote]), { first: vote, more: 2 });
});

test("otherwise the first task leads", () => {
  const review = task("Review this funding request", "amber", "/requests/1");
  const ready = task("Waiting period ended: ready to execute", "green");
  assert.deepEqual(attentionLead([review, ready]), { first: review, more: 1 });
});
