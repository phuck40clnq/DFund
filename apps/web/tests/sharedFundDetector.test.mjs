import assert from "node:assert/strict";
import { test } from "node:test";
import { createPublicClient, custom, encodeFunctionResult } from "viem";
import { foundry } from "viem/chains";
import { sharedFundAbi } from "@dfund/shared";
import { sharedFundDetector } from "../src/sharedFundDetector.ts";

// docs/plan-1112/05-app.md §2.6: a call that reverts means "no such function", so the fund is an old one.
// A network failure says nothing about the contract: it must not be remembered as "old fund".
const fund = "0x00000000000000000000000000000000000000f1";
const version1 = encodeFunctionResult({
  abi: sharedFundAbi,
  functionName: "sharedFundVersion",
  result: 1n,
});
const reverted = () => {
  throw Object.assign(new Error("execution reverted"), { code: 3, data: "0x" });
};
const offline = () => {
  throw new TypeError("fetch failed");
};

function detector(...answers) {
  let calls = 0;
  const client = createPublicClient({
    chain: foundry,
    transport: custom(
      {
        async request({ method }) {
          if (method !== "eth_call") throw new Error(`unexpected ${method}`);
          const answer = answers[Math.min(calls, answers.length - 1)];
          calls++;
          return answer();
        },
      },
      { retryCount: 0 },
    ),
  });
  const isShared = sharedFundDetector((address) =>
    client.readContract({ address, abi: sharedFundAbi, functionName: "sharedFundVersion" }),
  );
  return { isShared, calls: () => calls };
}

test("a network failure is not taken for an old fund, and is asked again next time", async () => {
  const { isShared, calls } = detector(offline, () => version1);
  await assert.rejects(isShared(fund));
  assert.equal(await isShared(fund), true);
  assert.equal(calls(), 2);
});

test("a call that reverts means an old fund, remembered", async () => {
  const { isShared, calls } = detector(reverted);
  assert.equal(await isShared(fund), false);
  assert.equal(await isShared(fund.toUpperCase().replace("0X", "0x")), false);
  assert.equal(calls(), 1);
});

test("an address with no code answers nothing: not a SharedFund", async () => {
  const { isShared } = detector(() => "0x");
  assert.equal(await isShared(fund), false);
});

test("sharedFundVersion() = 1 means a SharedFund, remembered", async () => {
  const { isShared, calls } = detector(() => version1);
  assert.equal(await isShared(fund), true);
  assert.equal(await isShared(fund), true);
  assert.equal(calls(), 1);
});
