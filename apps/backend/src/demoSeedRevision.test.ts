import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { addVariedSeedActivity } from "./demoSeedRevision.js";
import {
  amountCents,
  fundSpecs,
  seedDonationKey,
  seedTokenAmount,
  totalSeedDonations,
  validateSeedManifest,
  type DemoSeedManifest,
} from "./demoSeedPlan.js";

function baseline(): DemoSeedManifest {
  return {
    version: 1,
    batchId: randomUUID(),
    createdAt: new Date().toISOString(),
    accounts: Array.from({ length: 100 }, (_, index) => ({
      index,
      username: `demo26_${String(index + 1).padStart(3, "0")}`,
      password: "Demo password 123!",
      address: `0x${String(index + 1).padStart(40, "0")}`,
      salt: "fixture",
      password_hash: "fixture",
      wallet_cipher: "fixture",
      wallet_iv: "fixture",
      wallet_tag: "fixture",
    })),
    funds: fundSpecs().map((spec) => ({
      id: randomUUID(),
      organizationId: randomUUID(),
      name: spec.name,
      members: spec.members,
      approvers: spec.approvers,
      donations: spec.amounts.map((amount, account) => ({ account, amount })),
    })),
  };
}

test("activity upgrade preserves identities, fund IDs, old amounts and operation keys", () => {
  const original = baseline();
  const revised = addVariedSeedActivity(original);
  assert.deepEqual(revised.accounts, original.accounts);
  assert.equal(revised.batchId, original.batchId);
  for (const [index, fund] of revised.funds.entries()) {
    const previous = original.funds[index];
    assert.ok(previous);
    assert.equal(fund.id, previous.id);
    assert.equal(fund.organizationId, previous.organizationId);
    assert.equal(fund.approvers, previous.approvers);
    assert.deepEqual(fund.donations.slice(0, previous.donations.length), previous.donations);
    for (const donation of previous.donations)
      assert.equal(seedDonationKey(index, donation), `${index}-${donation.account}`);
    assert.ok(fund.members >= previous.members);
    assert.ok(amountCents(totalSeedDonations(fund.donations)) % 100 !== 0);
    assert.ok(fund.donations.filter((d) => d.account === 0).length > 1);
    assert.equal(
      new Set(fund.donations.map((d) => seedDonationKey(index, d))).size,
      fund.donations.length,
    );
  }
  assert.deepEqual(addVariedSeedActivity(revised), revised);
});

test("supplemental credits cover every extra contribution without altering legacy credit inputs", () => {
  const original = baseline(),
    revised = addVariedSeedActivity(original);
  const credits = revised.creditBatches?.find((batch) => batch.id === "activity-v2");
  assert.ok(credits);
  for (const account of original.accounts) {
    const legacy = revised.funds
      .flatMap((f) => f.donations)
      .filter((d) => d.id === undefined && d.account === account.index);
    assert.deepEqual(
      legacy,
      original.funds.flatMap((f) => f.donations).filter((d) => d.account === account.index),
    );
    const extras = revised.funds
      .flatMap((f) => f.donations)
      .filter((d) => d.id !== undefined && d.account === account.index);
    if (extras.length) {
      const credit = credits.amounts.find((c) => c.account === account.index);
      assert.ok(credit);
      assert.ok(amountCents(credit.amount) > amountCents(totalSeedDonations(extras)));
    }
  }
  validateSeedManifest(revised);
});

test("cent amounts convert exactly to token units and malformed or duplicate payment IDs are rejected", () => {
  assert.equal(seedTokenAmount(13.27), 13270000n);
  assert.equal(seedTokenAmount(0.37), 370000n);
  for (const value of [0, -1, NaN, Infinity, 1.234]) assert.throws(() => amountCents(value));
  const revised = addVariedSeedActivity(baseline());
  const fund = revised.funds[0];
  assert.ok(fund);
  const extra = fund.donations.find((d) => d.id);
  assert.ok(extra);
  fund.donations.push({ ...extra });
  assert.throws(() => validateSeedManifest(revised), /membership/);
});
