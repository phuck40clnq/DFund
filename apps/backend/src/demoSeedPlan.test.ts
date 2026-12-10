import assert from "node:assert/strict";
import { test } from "node:test";
import { fundThemeCodes } from "@dfund/shared";
import {
  demoCommonPool,
  demoFundPlan,
  legacySeedTheme,
  validateDemoFundPlan,
} from "./demoSeedPlan.js";

// docs/plan-1112/08-demo.md §2 and 05-app.md §4.4: the numbers the demo script relies on.
test("demo funds match the prepared data of the demo script", () => {
  const plan = demoFundPlan();
  validateDemoFundPlan(plan);
  const qd1 = plan.existing.find((f) => f.key === "qd1");
  const qd2 = plan.existing.find((f) => f.key === "qd2");
  assert.deepEqual(
    qd1?.donations.map((d) => d.amount),
    [500],
  );
  assert.equal(new Set(qd2?.donations.map((d) => d.account)).size, 20);
  assert.equal(
    qd2?.donations.reduce((t, d) => t + d.amount, 0),
    5000,
  );
  const qd3 = plan.created.find((f) => f.key === "qd3");
  assert.ok(qd3 && qd3.template === "club" && qd3.theme === "environment");
  assert.equal(qd3.members.length + 1, 3, "A and two seed accounts");
  assert.ok(qd3.spends.length >= 2);
  assert.equal(demoCommonPool(qd3), 2000);
  // 08-demo §2: QD3 has a contribution goal now that M1 is done. Its bar counts everything that
  // came in (05-app §5.6): 2,600 of 5,000 is 52%, short of the goal so the bar shows progress.
  const raised = [...qd3.contributions, ...qd3.donations].reduce((t, d) => t + d.amount, 0);
  assert.equal(raised, 2600);
  assert.equal(qd3.goal, 5000);
  const themes = new Set([...plan.existing, ...plan.created].map((f) => f.theme));
  assert.deepEqual([...themes].sort(), [...fundThemeCodes].sort(), "one fund per theme");
});

test("only funds that wait 2 minutes may have payments, so starting the demo never waits a day", () => {
  // The payments wait out the timelock in real time before `pnpm demo` starts the server.
  const plan = demoFundPlan();
  const slow = {
    ...plan,
    created: plan.created.map((fund) =>
      fund.spends.length > 0 ? { ...fund, policy: "balanced" as const } : fund,
    ),
  };
  assert.ok(plan.created.some((fund) => fund.spends.length > 0));
  assert.throws(() => validateDemoFundPlan(slow), /2-minute/);
});

test("the fallback accounts and real names stay out of the plan", () => {
  const plan = demoFundPlan();
  const used = [
    plan.qd1Recipient,
    ...plan.existing.flatMap((f) => f.donations.map((d) => d.account)),
    ...plan.created.flatMap((f) => [
      ...f.members,
      ...f.contributions.map((m) => m.account),
      ...f.donations.map((m) => m.account),
      ...f.spends.map((s) => s.recipient),
    ]),
  ];
  assert.ok(!used.includes(0) && !used.includes(1), "demo26_001 and demo26_002 are A′ and C′");
  assert.throws(() => validateDemoFundPlan({ ...plan, qd1Recipient: 0 }));
  assert.equal(legacySeedTheme("[Demo] Student Club"), "community");
  assert.equal(legacySeedTheme("[Demo] Emergency Support"), "charity");
});
