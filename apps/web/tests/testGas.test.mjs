import assert from "node:assert/strict";
import { test } from "node:test";
import { topUpTestGas } from "../src/testGas.ts";

// ADR-014 #13: on Base Sepolia, ask for test ETH only when the wallet cannot pay this transaction's fee.
function reads({ balance = 0n, fee = 1_000n, drip } = {}) {
  const calls = [];
  return {
    calls,
    reads: {
      balance: async () => {
        if (balance instanceof Error) throw balance;
        return balance;
      },
      fee: async () => {
        if (fee instanceof Error) throw fee;
        return fee;
      },
      drip: async () => {
        calls.push("drip");
        if (drip instanceof Error) throw drip;
      },
      onDrip: () => calls.push("status"),
    },
  };
}

test("a wallet that can pay twice the estimated fee is not dripped and sees no status", async () => {
  const { calls, reads: r } = reads({ balance: 2_000n, fee: 1_000n });
  assert.equal(await topUpTestGas(r), "enough");
  assert.deepEqual(calls, []);
});

test("a wallet short of the fee shows 'Getting test ETH' before asking the server", async () => {
  const { calls, reads: r } = reads({ balance: 1_999n, fee: 1_000n });
  assert.equal(await topUpTestGas(r), "dripped");
  assert.deepEqual(calls, ["status", "drip"]);
});

test("a refused or failed drip never blocks the transaction", async () => {
  const { calls, reads: r } = reads({ drip: new Error("429 Today's test gas is used up") });
  assert.equal(await topUpTestGas(r), "skipped");
  assert.deepEqual(calls, ["status", "drip"]);
});

test("an unreadable balance skips the drip; an unknown fee drips only an empty wallet", async () => {
  const unreadable = reads({ balance: new Error("RPC down") });
  assert.equal(await topUpTestGas(unreadable.reads), "skipped");
  assert.deepEqual(unreadable.calls, []);
  const empty = reads({ balance: 0n, fee: new Error("estimate failed") });
  assert.equal(await topUpTestGas(empty.reads), "dripped");
  const funded = reads({ balance: 1n, fee: new Error("estimate failed") });
  assert.equal(await topUpTestGas(funded.reads), "enough");
  assert.deepEqual(funded.calls, []);
});
