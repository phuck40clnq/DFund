import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createPublicClient,
  custom,
  decodeFunctionData,
  encodeFunctionResult,
  getContractAddress,
} from "viem";
import { foundry } from "viem/chains";
import { sharedFactoryAbi } from "@dfund/shared";
import { verifySharedFundOrigin } from "../src/sharedFundOrigin.ts";

// Before the web asks a wallet to approve a token payment to a fund, the fund must be one the
// configured SharedFund factory created, and it must hold the factory's token. Otherwise a link
// to any contract could collect an approval.
const factory = "0x00000000000000000000000000000000000000fa";
const token = "0x00000000000000000000000000000000000000aa";
const otherToken = "0x00000000000000000000000000000000000000bb";
// The factory makes funds with CREATE, so fund number i sits at nonce i + 1.
const second = getContractAddress({ from: factory, nonce: 2n });
const stranger = "0x00000000000000000000000000000000000000f9";

function chainWith({ count = 3n, factoryToken = token, listed = (index) => null, fail } = {}) {
  const reads = [];
  const client = createPublicClient({
    chain: foundry,
    transport: custom(
      {
        async request({ method, params }) {
          if (method !== "eth_call") throw new Error(`unexpected ${method}`);
          if (fail) throw new TypeError("fetch failed");
          const [{ to, data }] = params;
          assert.equal(to.toLowerCase(), factory);
          const { functionName, args } = decodeFunctionData({ abi: sharedFactoryAbi, data });
          reads.push(functionName);
          const result =
            functionName === "fundCount"
              ? count
              : functionName === "token"
                ? factoryToken
                : functionName === "fundAt"
                  ? (listed(args[0]) ?? getContractAddress({ from: factory, nonce: args[0] + 1n }))
                  : undefined;
          if (result === undefined) throw new Error(`unexpected ${functionName}`);
          return encodeFunctionResult({ abi: sharedFactoryAbi, functionName, result });
        },
      },
      { retryCount: 0 },
    ),
  });
  return { client, reads };
}

test("a contract the factory did not create is refused", async () => {
  const { client } = chainWith();
  await assert.rejects(
    verifySharedFundOrigin(client, { factory, fund: stranger, fundToken: token }),
    /not created by DFund/,
  );
});

test("an address the factory does not list is refused, even at one of its nonces", async () => {
  const { client } = chainWith({ listed: () => stranger });
  await assert.rejects(
    verifySharedFundOrigin(client, { factory, fund: second, fundToken: token }),
    /not created by DFund/,
  );
});

test("a fund beyond the factory's count is refused", async () => {
  const { client } = chainWith({ count: 1n });
  await assert.rejects(
    verifySharedFundOrigin(client, { factory, fund: second, fundToken: token }),
    /not created by DFund/,
  );
});

test("a fund whose token is not the factory's token is refused", async () => {
  const { client } = chainWith({ factoryToken: otherToken });
  await assert.rejects(
    verifySharedFundOrigin(client, { factory, fund: second, fundToken: token }),
    /does not use DFund's token/,
  );
});

test("without a configured factory nothing can be checked, so it is refused", async () => {
  const { client, reads } = chainWith();
  await assert.rejects(
    verifySharedFundOrigin(client, { factory: null, fund: second, fundToken: token }),
    /cannot check/,
  );
  assert.deepEqual(reads, []);
});

test("a failed read is refused, not taken as a pass", async () => {
  const { client } = chainWith({ fail: true });
  await assert.rejects(verifySharedFundOrigin(client, { factory, fund: second, fundToken: token }));
});

test("a fund the configured factory created, with the factory's token, passes", async () => {
  const { client, reads } = chainWith();
  await verifySharedFundOrigin(client, {
    factory,
    fund: second.toLowerCase(),
    fundToken: token.toUpperCase().replace("0X", "0x"),
  });
  assert.deepEqual(reads.sort(), ["fundAt", "fundCount", "token"]);
});
