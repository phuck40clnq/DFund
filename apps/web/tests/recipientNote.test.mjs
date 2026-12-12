import assert from "node:assert/strict";
import { test } from "node:test";
import { paysApprover, RECIPIENT_IS_APPROVER } from "../src/recipientNote.ts";

// R-73 (docs/plan-1112/02-rules.md): a payment whose recipient is also a member who approves payments.
const A = "0x00000000000000000000000000000000000000A1";
const B = "0x00000000000000000000000000000000000000b2";
const X = "0x00000000000000000000000000000000000000f9";

test("an empty or malformed recipient is never flagged", () => {
  assert.equal(paysApprover("", [A, B]), false);
  assert.equal(paysApprover("  ", [A, B]), false);
  assert.equal(paysApprover("0x1234", [A, B]), false);
  assert.equal(paysApprover("not an address", [A, B]), false);
});

test("a recipient outside the fund is not flagged", () => {
  assert.equal(paysApprover(X, [A, B]), false);
  assert.equal(paysApprover(X, []), false);
});

test("a member recipient is flagged whatever the letter case or spaces", () => {
  assert.equal(paysApprover(A, [A, B]), true);
  assert.equal(paysApprover(A.toLowerCase(), [A, B]), true);
  assert.equal(paysApprover(` ${B.toUpperCase().replace("0X", "0x")} `, [A, B]), true);
});

test("the label says it is a signal, never an accusation", () => {
  assert.equal(RECIPIENT_IS_APPROVER, "The recipient is an approving member.");
});
