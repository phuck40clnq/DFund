import assert from "node:assert/strict";
import { test } from "node:test";
import { walletCovers } from "../src/walletBalance.ts";

// Contribute and Donate right after "Add tokens": the page's balance may still say $0, so the check
// must read the wallet's token balance from the chain at the moment of the click.
const token = "0x00000000000000000000000000000000000000aa";
const owner = "0x00000000000000000000000000000000000000cc";
const money = (amount) => `$${amount}`;

function chainWith(balance) {
  const reads = [];
  return {
    reads,
    client: {
      async readContract({ address, functionName, args }) {
        reads.push({ address, functionName, args });
        if (balance instanceof Error) throw balance;
        return balance;
      },
    },
  };
}

test("tokens just added count, even before the page shows them", async () => {
  const { client, reads } = chainWith(100n);
  assert.equal(await walletCovers(client, { token, owner, value: 80n, money }), 100n);
  assert.deepEqual(reads, [{ address: token, functionName: "balanceOf", args: [owner] }]);
});

test("an amount above the wallet's balance is refused with the balance read now", async () => {
  const { client } = chainWith(50n);
  await assert.rejects(
    walletCovers(client, { token, owner, value: 80n, money }),
    /^Error: Your wallet has \$50\. Get test tokens first\.$/,
  );
});

test("the whole balance can be used", async () => {
  const { client } = chainWith(80n);
  assert.equal(await walletCovers(client, { token, owner, value: 80n, money }), 80n);
});

test("a failed read is refused, not taken as enough", async () => {
  const { client } = chainWith(new TypeError("fetch failed"));
  await assert.rejects(
    walletCovers(client, { token, owner, value: 1n, money }),
    /Could not read your wallet balance\. Nothing was signed\./,
  );
});
