process.env.NODE_ENV = "test";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Address, Hex } from "viem";

// ADR-014 #5: one test-ETH drip per account on Base Sepolia, with a daily cap for the whole server.
process.env.DEMO_LOCAL = "1";
process.env.DEMO_DATA_DIR = await mkdtemp(join(tmpdir(), "dfund-test-gas-"));
const { db, initializeDatabase, closeDatabase } = await import("./db.js");
const { dripTestGas, gasDripConfig } = await import("./testFunding.js");
const { dripNetworkKey, networkOf } = await import("./testGasConfig.js");
const { ClientError } = await import("./validation.js");
await initializeDatabase();
after(() => closeDatabase());

const faucet = "0x00000000000000000000000000000000000000f1" as Address;
const users = Array.from(
  { length: 14 },
  (_, index) => `0x00000000000000000000000000000000000000${(index + 16).toString(16)}` as Address,
);
for (const user of users)
  await db.query("INSERT INTO users(address,display_name) VALUES($1,'Gas check')", [user]);

const config = {
  amount: 1_000_000_000_000_000n,
  minimumBalance: 200_000_000_000_000n,
  reserve: 1_000_000_000_000_000n,
  dailyCap: 50,
  networkDailyCap: 3,
};
type Deps = Parameters<typeof dripTestGas>[1];
let networks = 0;
function fake(overrides: Partial<Deps> = {}) {
  const sent: { to: Address; value: bigint }[] = [];
  const balances = new Map<string, bigint>([[faucet, 10n ** 18n]]);
  const deps: Deps = {
    chainId: 84532,
    faucet,
    config,
    getBalance: async (address) => balances.get(address) ?? 0n,
    send: async (to, value) => {
      sent.push({ to, value });
      return `0x${"ab".repeat(32)}` as Hex;
    },
    wait: async () => undefined,
    allowAttempt: () => true,
    network: `network-${++networks}`,
    ...overrides,
  };
  return { deps, sent, balances };
}
const statusOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return 200;
  } catch (error) {
    assert.ok(error instanceof ClientError, String(error));
    return error.statusCode;
  }
};

test("refuses every chain but Base Sepolia and an unconfigured faucet, sending nothing", async () => {
  for (const chainId of [31337, 8453, 1]) {
    const { deps, sent } = fake({ chainId });
    assert.equal(await statusOf(dripTestGas(users[0] as Address, deps)), 403);
    assert.deepEqual(sent, []);
  }
  const { deps, sent } = fake({ faucet: null });
  assert.equal(await statusOf(dripTestGas(users[0] as Address, deps)), 503);
  assert.deepEqual(sent, []);
});

test("a wallet that already has gas is not dripped and keeps its one drip for later", async () => {
  const user = users[0] as Address;
  const { deps, sent, balances } = fake();
  balances.set(user, config.minimumBalance);
  assert.deepEqual(await dripTestGas(user, deps), { status: "not-needed" });
  assert.deepEqual(sent, []);
  balances.set(user, 0n);
  assert.equal((await dripTestGas(user, deps)).status, "sent");
  assert.deepEqual(sent, [{ to: user, value: config.amount }]);
});

test("each account is dripped once, even with concurrent requests", async () => {
  const user = users[1] as Address;
  const { deps, sent } = fake();
  const results = await Promise.all([1, 2, 3].map(() => dripTestGas(user, deps)));
  assert.equal(sent.length, 1);
  assert.deepEqual(results.map((result) => result.status).sort(), ["already", "already", "sent"]);
  assert.deepEqual(await dripTestGas(user, deps), { status: "already" });
  assert.equal(sent.length, 1);
});

test("the daily cap for the whole server returns 429 and sends nothing more", async () => {
  const { count } = (await db.query<{ count: string }>("SELECT count(*) FROM test_gas_drips"))
    .rows[0] as { count: string };
  const { deps, sent } = fake({ config: { ...config, dailyCap: Number(count) + 1 } });
  assert.equal((await dripTestGas(users[2] as Address, deps)).status, "sent");
  assert.equal(await statusOf(dripTestGas(users[3] as Address, deps)), 429);
  assert.equal(sent.length, 1);
});

test("the per-network limit returns 429 before any slot is taken", async () => {
  const user = users[3] as Address;
  const { deps, sent } = fake({ allowAttempt: () => false });
  assert.equal(await statusOf(dripTestGas(user, deps)), 429);
  assert.deepEqual(sent, []);
  const rows = await db.query("SELECT 1 FROM test_gas_drips WHERE address=$1", [user]);
  assert.equal(rows.rows.length, 0);
});

test("an empty faucet or a failed send gives the slot back", async () => {
  const user = users[4] as Address;
  const empty = fake();
  empty.balances.set(faucet, config.amount + config.reserve - 1n);
  assert.equal(await statusOf(dripTestGas(user, empty.deps)), 503);
  assert.deepEqual(empty.sent, []);
  const broken = fake({
    send: async () => {
      throw new Error("RPC down");
    },
  });
  assert.equal(await statusOf(dripTestGas(user, broken.deps)), 502);
  const working = fake();
  assert.equal((await dripTestGas(user, working.deps)).status, "sent");
  assert.equal(working.sent.length, 1);
});

test("a drip that was sent but not confirmed is never sent twice", async () => {
  const user = users[5] as Address;
  const slow = fake({
    wait: async () => {
      throw new Error("timeout");
    },
  });
  assert.equal(await statusOf(dripTestGas(user, slow.deps)), 502);
  const again = fake();
  assert.deepEqual(await dripTestGas(user, again.deps), { status: "already" });
  assert.deepEqual(again.sent, []);
});

test("drip settings are bounded", () => {
  assert.deepEqual(gasDripConfig({}), config);
  assert.equal(gasDripConfig({ FAUCET_DRIP_WEI: "500000000000000" }).amount, 500_000_000_000_000n);
  for (const env of [
    { FAUCET_DRIP_WEI: "0" },
    { FAUCET_DRIP_WEI: "10000000000000001" },
    { FAUCET_DRIP_WEI: "0.001" },
    { FAUCET_DAILY_CAP: "0" },
    { FAUCET_DAILY_CAP: "501" },
    { FAUCET_DAILY_CAP: "ten" },
  ])
    assert.throws(() => gasDripConfig(env), /FAUCET_/);
});

test("faucet transactions never overlap, so two sends cannot take the same nonce", async () => {
  let active = 0,
    most = 0;
  const { deps, sent } = fake({
    send: async (to, value) => {
      active++;
      most = Math.max(most, active);
      await new Promise((resolve) => setTimeout(resolve, 20));
      sent.push({ to, value });
      return `0x${"cd".repeat(32)}` as Hex;
    },
    wait: async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      active--;
    },
  });
  const results = await Promise.all(
    [users[6], users[7]].map((user) => dripTestGas(user as Address, deps)),
  );
  assert.deepEqual(
    results.map((result) => result.status),
    ["sent", "sent"],
  );
  assert.equal(sent.length, 2);
  assert.equal(most, 1);
});

test("one network gets at most 3 drips a day; another network still can", async () => {
  const shared = users.slice(8, 12) as Address[];
  const sent: Address[] = [];
  for (const user of shared.slice(0, 3)) {
    const { deps, sent: one } = fake({ network: "classroom" });
    assert.equal((await dripTestGas(user, deps)).status, "sent");
    sent.push(...one.map((item) => item.to));
  }
  const fourth = fake({ network: "classroom" });
  assert.equal(await statusOf(dripTestGas(shared[3] as Address, fourth.deps)), 429);
  assert.deepEqual(fourth.sent, []);
  const elsewhere = fake({ network: "home" });
  assert.equal((await dripTestGas(shared[3] as Address, elsewhere.deps)).status, "sent");
  assert.equal(sent.length, 3);
});

test("a failed send gives the network's daily slot back", async () => {
  const user = users[12] as Address;
  for (let attempt = 0; attempt < 4; attempt++) {
    const broken = fake({
      network: "flaky",
      send: async () => {
        throw new Error("RPC down");
      },
    });
    assert.equal(await statusOf(dripTestGas(user, broken.deps)), 502);
  }
  assert.equal((await dripTestGas(user, fake({ network: "flaky" }).deps)).status, "sent");
});

test("networks are keyed by IPv4 address or IPv6 /64, and stored only as a keyed hash", () => {
  assert.equal(networkOf("203.0.113.7"), "203.0.113.7");
  assert.equal(networkOf("::ffff:203.0.113.7"), "203.0.113.7");
  assert.equal(networkOf("2001:db8:1:2:aaaa::1"), networkOf("2001:0db8:1:2:bbbb:0:0:2"));
  assert.notEqual(networkOf("2001:db8:1:2::1"), networkOf("2001:db8:1:3::1"));
  assert.equal(networkOf("::1"), "0:0:0:0::/64");
  const key = dripNetworkKey("203.0.113.7", "secret-a");
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.equal(key, dripNetworkKey("203.0.113.7", "secret-a"));
  assert.notEqual(key, dripNetworkKey("203.0.113.7", "secret-b"));
  assert.notEqual(key, dripNetworkKey("203.0.113.8", "secret-a"));
  assert.equal(dripNetworkKey("2001:db8:1:2::1", "k"), dripNetworkKey("2001:db8:1:2::9", "k"));
});
