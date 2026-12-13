import assert from "node:assert/strict";
import test from "node:test";
import { goalProgress } from "../src/goalProgress.ts";

const unit = 1_000_000n;
const now = 1_800_000_000;
const inDays = (days) => new Date((now + days * 86_400) * 1000);

test("a goal of zero is refused", () => {
  assert.throws(() => goalProgress(0n, 0n, inDays(6), now), /greater than zero/);
});

test("after the deadline it says no refund happens on its own", () => {
  const view = goalProgress(3_200n * unit, 5_000n * unit, inDays(-1), now);
  assert.equal(view.percent, 64);
  assert.match(
    view.text,
    /· 64% · Ended on .+\. Missing the goal does not refund anyone automatically\.$/,
  );
});

test("the percentage rounds down with integers only", () => {
  const view = goalProgress(1n, 3n, inDays(6), now);
  assert.equal(view.percent, 33);
  assert.equal(goalProgress(2n * unit - 1n, 3n * unit, inDays(6), now).percent, 66);
});

test("progress shows amounts, percent and days left", () => {
  const view = goalProgress(3_200n * unit, 5_000n * unit, inDays(6.5), now);
  assert.deepEqual(view, {
    percent: 64,
    filled: 64,
    valueNow: 3_200n * unit,
    text: "$3,200 / $5,000 · 64% · 6 days left",
  });
});

test("under one day it counts hours", () => {
  const view = goalProgress(0n, 5_000n * unit, new Date((now + 3 * 3600 + 59) * 1000), now);
  assert.equal(view.text, "$0 / $5,000 · 0% · 3 hours left");
});

test("over the goal the bar is full and says reached", () => {
  const view = goalProgress(5_600n * unit, 5_000n * unit, inDays(-3), now);
  assert.deepEqual(view, {
    percent: 112,
    filled: 100,
    valueNow: 5_000n * unit,
    text: "$5,600 / $5,000 · Goal reached · 112%",
  });
});
