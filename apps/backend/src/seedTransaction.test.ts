import assert from "node:assert/strict";
import { test } from "node:test";
import { keccak256, type Hex } from "viem";
import type { QueryClient } from "./db.js";
import { seedTransaction } from "./seedTransaction.js";
import { fundSpecs } from "./demoSeedPlan.js";

test("seed transaction is journaled before broadcast and resume does not sign or pay twice", async () => {
  const raw: Hex = "0x123456";
  const rows: { transaction_hash: Hex; raw_transaction: Hex }[] = [];
  let confirmed = false,
    signing = 0,
    broadcasts = 0;
  const sql = {
    query: async (statement: string, params: unknown[]) => {
      if (statement.startsWith("INSERT"))
        rows.push({ transaction_hash: params[2] as Hex, raw_transaction: params[3] as Hex });
      return { rows: statement.startsWith("SELECT") ? rows : [] };
    },
  } as QueryClient;
  const options = {
    sql,
    batchId: "batch",
    operation: "donation",
    sign: async () => {
      signing++;
      return raw;
    },
    receipt: async () => {
      if (!confirmed) throw new Error("missing");
      return { status: "success" };
    },
    broadcast: async (serialized: Hex) => {
      assert.equal(rows.length, 1);
      assert.equal(serialized, raw);
      broadcasts++;
    },
    find: async () => {
      throw new Error("not pending");
    },
    wait: async () => {
      confirmed = true;
      return { status: "success" };
    },
  };
  await seedTransaction(options);
  await seedTransaction(options);
  assert.equal(signing, 1);
  assert.equal(broadcasts, 1);
  assert.equal(rows[0]?.transaction_hash, keccak256(raw));
});

test("interrupted broadcast reuses the same persisted transaction and errors do not report success", async () => {
  const raw: Hex = "0x123456";
  const hash = keccak256(raw);
  const sql = {
    query: async () => ({ rows: [{ transaction_hash: hash, raw_transaction: raw }] }),
  } as QueryClient;
  let sent = "";
  const options = {
    sql,
    batchId: "batch",
    operation: "donation",
    sign: async (): Promise<Hex> => {
      throw new Error("must not sign again");
    },
    receipt: async (): Promise<{ status: string }> => {
      throw new Error("missing");
    },
    broadcast: async (serialized: Hex) => {
      sent = serialized;
      throw new Error("already known");
    },
    find: async (saved: Hex) => {
      assert.equal(saved, hash);
      return {};
    },
    wait: async () => ({ status: "success" }),
  };
  await seedTransaction(options);
  assert.equal(sent, raw);
  await assert.rejects(
    seedTransaction({ ...options, wait: async () => ({ status: "reverted" }) }),
    /reverted/,
  );
  await assert.rejects(
    seedTransaction({
      ...options,
      find: async () => {
        throw new Error("network failed");
      },
    }),
    /network failed/,
  );
});

test("six fund scenarios respect the 20-approver limit with donors, passive members and inactive users", () => {
  const funds = fundSpecs();
  assert.equal(funds.length, 6);
  assert.equal(Math.max(...funds.map((f) => f.members)), 90);
  assert.equal(Math.max(...funds.map((f) => f.approvers)), 20);
  assert.equal(
    funds.reduce((sum, f) => sum + f.amounts.length, 0),
    201,
  );
  assert.equal(
    funds.flatMap((f) => f.amounts).reduce((sum, amount) => sum + amount, 0),
    90845,
  );
  for (const fund of funds) {
    assert.ok(fund.amounts.length < fund.members);
    assert.ok(fund.approvers >= 2 && fund.approvers <= 20);
    assert.ok(Math.min(...fund.amounts) < Math.max(...fund.amounts));
  }
});
