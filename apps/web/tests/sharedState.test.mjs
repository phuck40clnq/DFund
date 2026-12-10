import assert from "node:assert/strict";
import { test } from "node:test";
import { formatRemaining, SharedState, stateView } from "../src/sharedState.ts";

// docs/plan-1112/05-app.md §5.4 and SC-08: labels per SharedFund state, and the wall clock beats a stale block.
const at = { deadline: 1_000n, executableAt: 2_000n, executionDeadline: 3_000n, approvedAt: 0n };

test("SharedFund codes use their own table, not the old contract's", () => {
  // Code 3 is "Timelocked" here; the old table would call it "Expired".
  assert.equal(stateView(3, at, 1_500).label, "Waiting");
  assert.equal(stateView(3, at, 1_500).tone, "blue");
  assert.equal(stateView(5, at, 0).label, "Executed");
  assert.equal(stateView(8, at, 0).label, "Superseded");
});

test("expired voting and a missed execution window read differently", () => {
  assert.equal(stateView(SharedState.Expired, at, 0).label, "Voting expired");
  assert.equal(
    stateView(SharedState.Expired, { ...at, approvedAt: 900n }, 0).label,
    "Execution window missed",
  );
});

test("the clock moves a stale state on without a new block (R-81)", () => {
  const ready = stateView(SharedState.Timelocked, at, 2_000);
  assert.equal(ready.state, SharedState.Executable);
  assert.equal(ready.label, "Ready to execute");
  assert.equal(stateView(SharedState.Active, at, 1_000).label, "Voting expired");
  assert.equal(
    stateView(SharedState.Executable, { ...at, approvedAt: 1n }, 3_000).label,
    "Execution window missed",
  );
  assert.equal(stateView(SharedState.Timelocked, at, 1_880).until, 2_000);
});

test("countdowns", () => {
  assert.equal(formatRemaining(120), "2:00");
  assert.equal(formatRemaining(59), "0:59");
  assert.equal(formatRemaining(3_900), "1 h 05 min");
  assert.equal(formatRemaining(90_000), "1 day 1 h");
  assert.equal(formatRemaining(-5), "0:00");
});
