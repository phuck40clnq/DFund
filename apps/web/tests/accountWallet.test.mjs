import assert from "node:assert/strict";
import { test } from "node:test";
import { privateKeyToAccount } from "viem/accounts";
import { recoverMessageAddress } from "viem";
import { accountWallet } from "../src/accountWallet.ts";
const key = "0x" + "1".repeat(64);
const account = privateKeyToAccount(key);
test("restored wallet reads its address without unlocking; first signature unlocks once", async () => {
  let calls = 0;
  const wallet = accountWallet(
    account.address,
    31337,
    async () => {
      calls++;
      return key;
    },
    () => true,
  );
  assert.equal(wallet.address, account.address);
  assert.equal(wallet.localAccount, undefined);
  assert.equal(calls, 0);
  const signature = await wallet.sign("hello");
  assert.equal(await recoverMessageAddress({ message: "hello", signature }), account.address);
  await wallet.sign("again");
  assert.equal(calls, 1);
});
test("simultaneous signing shares one unlock request", async () => {
  let release;
  let calls = 0;
  const wallet = accountWallet(
    account.address,
    31337,
    () => {
      calls++;
      return new Promise((resolve) => {
        release = resolve;
      });
    },
    () => true,
  );
  const first = wallet.getAccount();
  const second = wallet.getAccount();
  assert.equal(calls, 1);
  release(key);
  assert.equal((await first).address, (await second).address);
});
test("cancelled unlock can be retried; a mismatched key is never cached", async () => {
  let calls = 0;
  const wallet = accountWallet(
    account.address,
    31337,
    async () => {
      calls++;
      if (calls === 1) throw new Error("Cancelled");
      return calls === 2 ? "0x" + "2".repeat(64) : key;
    },
    () => true,
  );
  await assert.rejects(wallet.sign("hello"), /Cancelled/);
  await assert.rejects(wallet.sign("hello"), /does not match/);
  assert.equal((await wallet.getAccount()).address, account.address);
  assert.equal(calls, 3);
});
test("session changes invalidate both cached keys and pending unlocks", async () => {
  let current = true;
  const warm = accountWallet(
    account.address,
    31337,
    async () => key,
    () => current,
    key,
  );
  current = false;
  await assert.rejects(warm.sign("hello"), /account changed/);
  let release;
  current = true;
  const cold = accountWallet(
    account.address,
    31337,
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
    () => current,
  );
  const unlocking = cold.sign("hello");
  current = false;
  release(key);
  await assert.rejects(unlocking, /account changed/);
});
test("fresh login signs without a second password prompt", async () => {
  const wallet = accountWallet(
    account.address,
    31337,
    async () => {
      throw new Error("Unexpected unlock");
    },
    () => true,
    key,
  );
  assert.equal((await wallet.getAccount()).address, account.address);
});
