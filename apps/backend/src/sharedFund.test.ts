import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { encodeAbiParameters, encodeEventTopics, getAddress, type AbiEvent, type Hex } from "viem";
import { factoryAbi, sharedFundEventAbi } from "@dfund/shared";
import { ClientError, hash } from "./validation.js";

// S3 of docs/plan-1112 (05-app.md §8.1): two factories, kind detection, indexer, relayer, requests, themes,
// goals, reminders and notifications. The chain is stubbed: each test sets the reads it needs.
process.env.NODE_ENV = "test";
process.env.DEMO_LOCAL = "1";
process.env.DEMO_DATA_DIR = await mkdtemp(join(tmpdir(), "dfund-shared-"));
const legacyFactory = "0x0000000000000000000000000000000000000F01";
const sharedFactory = "0x0000000000000000000000000000000000000F02";
process.env.FACTORY_ADDRESS = legacyFactory;
process.env.SHARED_FACTORY_ADDRESS = sharedFactory;
delete process.env.FALLBACK_MODE;

const { db, initializeDatabase, closeDatabase } = await import("./db.js");
const chain = await import("./chain.js");
const { registerDraftRoutes } = await import("./drafts.js");
const { registerRequestRoutes } = await import("./requests.js");
const { registerRelayRoutes } = await import("./relayer.js");
const { registerFundProfileRoutes } = await import("./fundProfile.js");
const { registerNotificationRoutes, deriveNotifications } = await import("./notifications.js");
const { decodeFundLog, registerHistoryRoutes, syncFund, UnknownFundLogError } =
  await import("./indexer.js");
await initializeDatabase();

const owner = "0x0000000000000000000000000000000000000001",
  member = "0x0000000000000000000000000000000000000002",
  stranger = "0x0000000000000000000000000000000000000003",
  noAccount = "0x0000000000000000000000000000000000000004",
  fund = "0x0000000000000000000000000000000000000010",
  legacyFund = "0x0000000000000000000000000000000000000011";
for (const address of [owner, member, stranger]) {
  await db.query("INSERT INTO users(address,display_name) VALUES($1,$1)", [address]);
  await db.query(
    "INSERT INTO sessions(token_hash,address,expires_at,auth_provider) VALUES($1,$2,now()+interval '1 hour','password')",
    [hash(address), address],
  );
}
for (const [address, kind] of [
  [fund, "shared"],
  [legacyFund, "legacy"],
] as const) {
  const id = crypto.randomUUID();
  await db.query(
    "INSERT INTO drafts(id,owner_address,name,description,threshold,voting_duration,fund_address,transaction_hash,fund_kind) VALUES($1,$2,$3,'d',2,3600,$4,$5,$6)",
    [id, owner, `Fund ${kind}`, address, "0x" + "ab".repeat(32), kind],
  );
  for (const address_ of [owner, member])
    await db.query(
      "INSERT INTO draft_members(id,draft_id,address,display_name,accepted_at) VALUES($1,$2,$3,$3,now())",
      [crypto.randomUUID(), id, address_],
    );
}

/** Encodes a log the way a contract would emit it. */
function encodeLog(item: AbiEvent, args: Record<string, unknown>) {
  const topics = encodeEventTopics({ abi: [item], eventName: item.name, args } as never) as Hex[];
  const plain = item.inputs.filter((input) => !input.indexed);
  const data = encodeAbiParameters(
    plain,
    plain.map((input) => args[input.name ?? ""]),
  );
  return { topics, data };
}

// ---------------------------------------------------------------- chain stub
const onChainMembers = new Set([owner, member, noAccount]);
const contributed = new Map<string, bigint>();
const sharedFunds = new Set([fund]);
let simulations = 0;
const client = chain.publicClient as unknown as Record<string, unknown>;
const original = { ...client };
client.readContract = async (input: {
  address: string;
  functionName: string;
  args?: readonly unknown[];
}) => {
  const address = input.address.toLowerCase();
  const arg = String(input.args?.[0] ?? "").toLowerCase();
  switch (input.functionName) {
    case "sharedFundVersion":
      if (sharedFunds.has(address)) return 1n;
      throw new Error("no such function");
    case "treasuryVersion":
      return 2n;
    case "isMember":
      return onChainMembers.has(arg);
    case "contributedBy":
      return contributed.get(arg) ?? 0n;
    case "closed":
      return false;
    case "members":
      return [owner, member].map((value) => getAddress(value));
    case "threshold":
      return 2n;
    default:
      throw new Error("Unexpected chain read: " + input.functionName);
  }
};
client.simulateContract = async () => {
  simulations++;
  throw new Error("must not simulate");
};
client.getBalance = async () => 10n ** 18n;

const app = Fastify();
const routes: { method: string; url: string }[] = [];
app.addHook("onRoute", (route) => {
  for (const method of [route.method].flat()) routes.push({ method, url: route.url });
});
await app.register(cookie);
app.setErrorHandler((error, _request, reply) =>
  error instanceof ClientError
    ? reply.code(error.statusCode).send({ error: error.message })
    : reply.code(500).send({ error: String(error) }),
);
registerDraftRoutes(app, async () => ({ ok: false, factory: null, kind: null }));
registerRequestRoutes(app);
registerRelayRoutes(app);
registerHistoryRoutes(app);
const before = routes.length;
registerFundProfileRoutes(app);
registerNotificationRoutes(app);
const newRoutes = routes.slice(before);
await app.ready();

const call = (user: string, method: string, url: string, payload?: unknown) =>
  app.inject({
    method: method as "GET",
    url,
    payload: payload as Record<string, unknown>,
    headers: { cookie: `dfund_session=${user}` },
  });

beforeEach(() => {
  delete process.env.FALLBACK_MODE;
});
after(async () => {
  Object.assign(client, original);
  await app.close();
  await closeDatabase();
});

// ---------------------------------------------------------------- factories and deployment checks

test("config helpers follow fallback mode", () => {
  assert.equal(chain.creationFactoryAddress(), getAddress(sharedFactory));
  assert.deepEqual(
    chain.acceptedFactories().map((factory) => factory.kind),
    ["shared"],
  );
  process.env.FALLBACK_MODE = "1";
  assert.equal(chain.creationFactoryAddress(), getAddress(legacyFactory));
  assert.deepEqual(
    chain.acceptedFactories().map((factory) => factory.kind),
    ["shared", "legacy"],
  );
  delete process.env.SHARED_FACTORY_ADDRESS;
  assert.doesNotThrow(() => chain.assertFactoryConfig());
  delete process.env.FALLBACK_MODE;
  assert.throws(() => chain.assertFactoryConfig(), /SHARED_FACTORY_ADDRESS is required/);
  process.env.SHARED_FACTORY_ADDRESS = sharedFactory;
});

async function verifyThrough(
  factory: string,
  createdFund: string,
  sent: { to?: string; from?: string; creator?: string } = {},
) {
  const saved = { ...client };
  client.getTransactionReceipt = async () => ({
    status: "success",
    logs: [
      {
        address: factory,
        ...encodeLog(factoryAbi[2], {
          fund: getAddress(createdFund),
          creator: getAddress(sent.creator ?? owner),
          name: "F",
        }),
      },
    ],
  });
  client.getTransaction = async () => ({ from: sent.from ?? owner, to: sent.to ?? factory });
  const read = client.readContract as (input: { functionName: string }) => Promise<unknown>;
  client.readContract = async (input: { functionName: string; address: string }) => {
    switch (input.functionName) {
      case "name":
        return "F";
      case "members":
        return [getAddress(owner), getAddress(member)];
      case "threshold":
        return 2n;
      case "votingDuration":
        return 3600n;
      case "token":
        return "0x0000000000000000000000000000000000000AAA";
      case "policy":
        return [0, 0, 3600, 0];
      default:
        return read(input);
    }
  };
  try {
    return await chain.verifyFundDeployment({
      fundAddress: getAddress(createdFund),
      transactionHash: ("0x" + "cd".repeat(32)) as Hex,
      owner: getAddress(owner),
      name: "F",
      members: [getAddress(owner), getAddress(member)],
      threshold: 2,
      votingDuration: 3600,
      policy: { largeSpendBps: 0, largeThreshold: 0, timelock: 3600, vetoThreshold: 0 },
    });
  } finally {
    Object.assign(client, saved);
  }
}

test("a deployment through the old factory is refused while fallback mode is off", async () => {
  assert.equal((await verifyThrough(legacyFactory, legacyFund)).ok, false);
});

test("a deployment through the new factory is accepted as a shared fund", async () => {
  assert.deepEqual(await verifyThrough(sharedFactory, fund), {
    ok: true,
    factory: getAddress(sharedFactory),
    kind: "shared",
  });
});

test("a MetaMask smart-account (EIP-7702) deployment, sent to the owner's own address, is accepted", async () => {
  assert.deepEqual(await verifyThrough(sharedFactory, fund, { to: owner }), {
    ok: true,
    factory: getAddress(sharedFactory),
    kind: "shared",
  });
});

test("a deploy relayed by MetaMask (another sender and target) is accepted when the factory names the owner", async () => {
  assert.equal(
    (await verifyThrough(sharedFactory, fund, { from: stranger, to: stranger })).ok,
    true,
  );
});

test("a fund the factory says someone else created is refused, whoever sent the transaction", async () => {
  assert.equal((await verifyThrough(sharedFactory, fund, { creator: stranger })).ok, false);
  assert.equal(
    (await verifyThrough(sharedFactory, fund, { to: owner, creator: stranger })).ok,
    false,
  );
  assert.equal(
    (await verifyThrough(sharedFactory, fund, { from: stranger, to: stranger, creator: stranger }))
      .ok,
    false,
  );
});

test("a deployment through the old factory is accepted as legacy in fallback mode", async () => {
  process.env.FALLBACK_MODE = "1";
  const result = await verifyThrough(legacyFactory, legacyFund);
  assert.equal(result.ok, true);
  assert.equal(result.kind, "legacy");
});

test("contract kind is detected in the order of 05-app.md §2.6", async () => {
  assert.equal(await chain.detectContractKind(getAddress(fund)), "shared");
  assert.equal(await chain.detectContractKind(getAddress(legacyFund)), "legacy-club");
});

// ---------------------------------------------------------------- relayer and requests

test("the relayer refuses SharedFund votes without simulating or sending", async () => {
  const response = await call(owner, "POST", "/relay/vote", {
    fund,
    id: "0",
    approve: true,
    signature: "0x" + "11".repeat(65),
  });
  assert.equal(response.statusCode, 409, response.body);
  assert.match(response.json().error, /not available for this fund type/);
  assert.equal(simulations, 0);
});

test("funding requests accept a SharedFund", async () => {
  const response = await call(member, "POST", `/funds/${fund}/requests`, {
    title: "Books",
    details: "Books for the reading group.",
    amount: "25",
    recipient: stranger,
  });
  assert.equal(response.statusCode, 200, response.body);
});

// ---------------------------------------------------------------- drafts: template and theme

test("drafts validate template and theme, and new funds must wait at least a minute", async () => {
  const base = { name: "Trip", description: "Saving for a trip", votingDuration: 3600 };
  const bad = [
    { ...base, theme: "casino" },
    { ...base, template: "company" },
    { ...base, policy: { timelock: 30 } },
    { ...base, policy: { timelock: 0 } },
  ];
  for (const payload of bad)
    assert.equal((await call(owner, "POST", "/drafts", payload)).statusCode, 400);
  const created = await call(owner, "POST", "/drafts", { ...base, theme: "travel" });
  assert.equal(created.statusCode, 200, created.body);
  assert.equal(created.json().template, "friends");
  assert.equal(created.json().theme, "travel");
  const saved = (await call(owner, "GET", `/drafts/${created.json().id}`)).json().draft;
  assert.equal(saved.timelock, 3600);
  assert.equal(saved.kind, null);
  assert.equal(saved.goal, null);

  process.env.FALLBACK_MODE = "1";
  const fallback = await call(owner, "POST", "/drafts", { ...base, template: "friends" });
  assert.equal(fallback.statusCode, 400);
  const club = await call(owner, "POST", "/drafts", { ...base, policy: { timelock: 0 } });
  assert.equal(club.statusCode, 200, club.body);
});

// ---------------------------------------------------------------- profile and goal (M1)

test("profile is readable by any signed-in user", async () => {
  const response = await call(stranger, "GET", `/funds/${fund}/profile`);
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().kind, "shared");
  assert.equal(response.json().theme, "community");
  assert.equal((await call(stranger, "GET", `/funds/0x${"9".repeat(40)}/profile`)).statusCode, 404);
});

test("goal: members set and clear it; bad values, outsiders and old funds are refused", async () => {
  const deadline = new Date(Date.now() + 7 * 86_400_000).toISOString();
  const url = `/funds/${fund}/goal`;
  for (const payload of [
    { amount: "0", deadline },
    { amount: "007", deadline },
    { amount: "1000000000000001", deadline },
    { amount: 5, deadline },
    { amount: "100", deadline: "soon" },
    { amount: "100", deadline: new Date(Date.now() + 60_000).toISOString() },
    { amount: "100", deadline: new Date(Date.now() + 400 * 86_400_000).toISOString() },
  ])
    assert.equal(
      (await call(member, "PUT", url, payload)).statusCode,
      400,
      JSON.stringify(payload),
    );
  assert.equal((await call(stranger, "PUT", url, { amount: "100", deadline })).statusCode, 403);
  assert.equal(
    (await call(member, "PUT", `/funds/${legacyFund}/goal`, { amount: "100", deadline }))
      .statusCode,
    409,
  );
  const saved = await call(member, "PUT", url, { amount: "10000000000", deadline });
  assert.equal(saved.statusCode, 200, saved.body);
  assert.equal(saved.json().goal.amount, "10000000000");
  assert.equal(saved.json().goal.updatedBy, getAddress(member));
  assert.equal((await call(stranger, "DELETE", url)).statusCode, 403);
  assert.deepEqual((await call(owner, "DELETE", url)).json(), { goal: null });
});

// ---------------------------------------------------------------- reminders (M2)

test("reminders: every check of 05-app.md §7 has its own answer, and the 24-hour limit holds", async () => {
  const url = `/funds/${fund}/reminders`;
  const send = (user: string, target: unknown, address = fund) =>
    call(user, "POST", `/funds/${address}/reminders`, { member: target });
  assert.equal((await app.inject({ method: "POST", url, payload: { member } })).statusCode, 401);
  assert.equal((await send(owner, member, `0x${"9".repeat(40)}`)).statusCode, 404);
  assert.equal((await send(owner, member, legacyFund)).statusCode, 409);
  assert.equal((await send(owner, "nobody")).statusCode, 400);
  assert.equal((await send(owner, owner)).statusCode, 400);
  assert.equal((await send(stranger, member)).statusCode, 403);
  assert.equal((await send(owner, stranger)).statusCode, 400);
  contributed.set(member, 5n);
  assert.equal((await send(owner, member)).statusCode, 409);
  contributed.delete(member);
  assert.equal((await send(owner, noAccount)).statusCode, 404);

  const first = await send(owner, member);
  assert.equal(first.statusCode, 201, first.body);
  const second = await send(owner, member);
  assert.equal(second.statusCode, 429);
  assert.ok(second.json().retryAfter > 86_000);
  const mine = (await call(owner, "GET", `/funds/${fund}/reminders/mine`)).json();
  assert.deepEqual(
    mine.reminders.map((row: { member: string }) => row.member),
    [getAddress(member)],
  );
  const inbox = (await call(member, "GET", "/notifications")).json();
  const reminder = inbox.notifications.find((row: { kind: string }) => row.kind === "reminder");
  assert.equal(reminder.sender.address, getAddress(owner));
  assert.equal(reminder.fund.name, "Fund shared");
});

// ---------------------------------------------------------------- notifications (O16)

async function addEvent(name: string, args: Record<string, unknown>, block: number) {
  await db.query(
    "INSERT INTO fund_events(fund_address,block_number,block_hash,block_time,transaction_hash,log_index,event_name,args) VALUES($1,$2,$3,now(),$4,0,$5,$6)",
    [
      fund,
      block,
      "0x" + "00".repeat(32),
      "0x" + block.toString(16).padStart(64, "0"),
      name,
      JSON.stringify(args),
    ],
  );
}

test("notifications are created once per event and skip the member's own actions", async () => {
  const now = Math.floor(Date.now() / 1000);
  await addEvent("ProposalCreated", { id: "7", proposer: getAddress(owner) }, 101);
  await addEvent("ProposalCreated", { id: "8", proposer: getAddress(member) }, 102);
  await addEvent(
    "ProposalApproved",
    { id: "7", executableAt: String(now - 10), executionDeadline: String(now + 86_400) },
    103,
  );
  await addEvent("MemberExited", { member: getAddress(stranger), reason: 0 }, 104);
  await addEvent("MemberExited", { member: getAddress(noAccount), reason: 2 }, 105);
  await call(member, "GET", "/notifications");
  const inbox = (await call(member, "GET", "/notifications")).json();
  const kinds = inbox.notifications
    .filter((row: { kind: string }) => row.kind !== "reminder")
    .map((row: { kind: string; proposalId: string | null }) => `${row.kind}:${row.proposalId}`)
    .sort();
  assert.deepEqual(kinds, ["N-01:7", "N-03:7", "N-04:7", "N-08:null"]);
  const exited = inbox.notifications.find((row: { kind: string }) => row.kind === "N-08");
  assert.equal(exited.subject.address, getAddress(stranger));
  assert.equal(exited.exit, "left");
  const count = await db.query<{ count: string }>(
    "SELECT count(*) FROM notifications WHERE recipient=$1 AND kind <> 'reminder'",
    [member],
  );
  assert.equal(Number(count.rows[0]?.count), 4);

  assert.ok(inbox.unread >= 5);
  assert.equal((await call(member, "POST", "/notifications/read", { ids: [] })).statusCode, 400);
  const read = await call(member, "POST", "/notifications/read", {
    ids: [inbox.notifications[0].id],
  });
  assert.equal(read.json().unread, inbox.unread - 1);
  assert.equal((await call(member, "POST", "/notifications/read", { all: true })).json().unread, 0);
  assert.equal((await call(stranger, "GET", "/notifications")).json().notifications.length, 0);
});

test("N-04 appears only between executableAt and the deadline of a proposal still pending", () => {
  const now = 1_000_000_000_000;
  const seconds = now / 1000;
  const event = (name: string, args: Record<string, unknown>, block: number) => ({
    fund_address: fund,
    block_number: String(block),
    block_time: new Date(now).toISOString(),
    transaction_hash: "0x" + String(block).padStart(64, "0"),
    log_index: 0,
    event_name: name,
    args,
  });
  const approved = (executableAt: number) =>
    event(
      "ProposalApproved",
      { id: "1", executableAt: String(executableAt), executionDeadline: String(seconds + 1000) },
      1,
    );
  const n04 = (events: ReturnType<typeof event>[]) =>
    deriveNotifications(fund, member, events, now).filter((item) => item.kind === "N-04").length;
  assert.equal(n04([approved(seconds + 5)]), 0);
  assert.equal(n04([approved(seconds)]), 1);
  assert.equal(n04([approved(seconds - 2000)]), 1);
  for (const ending of ["ProposalExecuted", "ProposalVetoed", "ProposalCancelled"])
    assert.equal(n04([approved(seconds), event(ending, { id: "1" }, 2)]), 0, ending);
  assert.equal(n04([approved(seconds), event("EpochAdvanced", { epoch: 1 }, 2)]), 0);
  assert.equal(n04([approved(seconds), event("ProposalExecuted", { id: "2" }, 2)]), 1);
});

// ---------------------------------------------------------------- indexer

const sample = (type: string): unknown => {
  if (type === "address") return getAddress(owner);
  if (type === "bool") return true;
  if (type === "string") return "label";
  if (type === "bytes32") return ("0x" + "11".repeat(32)) as Hex;
  return 1n;
};
const sharedLogs = sharedFundEventAbi.map((item, index) => ({
  ...encodeLog(
    item,
    Object.fromEntries(item.inputs.map((input) => [input.name, sample(input.type)])),
  ),
  address: getAddress(fund),
  blockNumber: 5n,
  blockHash: ("0x" + "22".repeat(32)) as Hex,
  transactionHash: ("0x" + "33".repeat(32)) as Hex,
  logIndex: index,
}));

test("the indexer records all 19 SharedFund events", async () => {
  assert.equal(sharedFundEventAbi.length, 19);
  const saved = { ...client };
  client.getTransactionReceipt = async () => ({ blockNumber: 5n });
  client.getBlockNumber = async () => 5n;
  client.getBlock = async () => ({ timestamp: BigInt(Math.floor(Date.now() / 1000)) });
  client.getLogs = async () => sharedLogs;
  try {
    await db.query("DELETE FROM fund_events WHERE fund_address=$1", [fund]);
    await syncFund({
      fund_address: fund,
      transaction_hash: "0x" + "ab".repeat(32),
      fund_kind: "shared",
    });
  } finally {
    Object.assign(client, saved);
  }
  const names = await db.query<{ event_name: string }>(
    "SELECT DISTINCT event_name FROM fund_events WHERE fund_address=$1",
    [fund],
  );
  assert.deepEqual(
    names.rows.map((row) => row.event_name).sort(),
    sharedFundEventAbi.map((item) => item.name).sort(),
  );
});

test("an unknown SharedFund log stops the sync without moving the cursor", async () => {
  const first = sharedLogs[0];
  assert.ok(first);
  const unknown = { ...first, topics: [("0x" + "99".repeat(32)) as Hex] };
  assert.throws(
    () => decodeFundLog("shared", fund, unknown as never),
    (error: unknown) => error instanceof UnknownFundLogError && error.topic0 === unknown.topics[0],
  );
  assert.equal(decodeFundLog("legacy", fund, unknown as never), null);
  const saved = { ...client };
  const cursorBefore = await db.query(
    "SELECT last_block FROM fund_event_cursor WHERE fund_address=$1",
    [fund],
  );
  client.getTransactionReceipt = async () => ({ blockNumber: 5n });
  client.getBlockNumber = async () => 9n;
  client.getBlock = async () => ({ timestamp: 1n });
  client.getLogs = async () => [{ ...unknown, blockNumber: 9n }];
  try {
    await assert.rejects(
      syncFund({
        fund_address: fund,
        transaction_hash: "0x" + "ab".repeat(32),
        fund_kind: "shared",
      }),
      UnknownFundLogError,
    );
  } finally {
    Object.assign(client, saved);
  }
  const cursorAfter = await db.query(
    "SELECT last_block FROM fund_event_cursor WHERE fund_address=$1",
    [fund],
  );
  assert.deepEqual(cursorAfter.rows, cursorBefore.rows);
});

test("the indexer reads logs at most 200 blocks at a time (public Base RPC limit)", async () => {
  const fresh = "0x0000000000000000000000000000000000000012";
  const ranges: [bigint, bigint][] = [];
  const saved = { ...client };
  client.getTransactionReceipt = async () => ({ blockNumber: 5n });
  client.getBlockNumber = async () => 1000n;
  client.getLogs = async (input: { fromBlock: bigint; toBlock: bigint }) => {
    ranges.push([input.fromBlock, input.toBlock]);
    return [];
  };
  try {
    await syncFund({
      fund_address: fresh,
      transaction_hash: "0x" + "ab".repeat(32),
      fund_kind: "shared",
    });
  } finally {
    Object.assign(client, saved);
    await db.query("DELETE FROM fund_event_cursor WHERE fund_address=$1", [fresh]);
  }
  assert.ok(ranges.every(([from, to]) => to - from < 200n));
  assert.equal(ranges[0]?.[0], 5n);
  assert.equal(ranges.at(-1)?.[1], 1000n);
  assert.ok(
    ranges.every(([from], index) => index === 0 || from === (ranges[index - 1]?.[1] ?? 0n) + 1n),
  );
});

test("anyone signed in can read a SharedFund's history; old funds stay members-only", async () => {
  const saved = { ...client };
  client.getTransactionReceipt = async () => {
    throw new Error("offline");
  };
  try {
    assert.equal((await call(stranger, "GET", `/funds/${fund}/history`)).statusCode, 200);
    assert.equal((await call(stranger, "GET", `/funds/${legacyFund}/history`)).statusCode, 403);
    assert.equal(
      (await app.inject({ method: "GET", url: `/funds/${fund}/history` })).statusCode,
      401,
    );
  } finally {
    Object.assign(client, saved);
  }
});

// ---------------------------------------------------------------- R-74

test("no new route creates proposals, votes, vetoes, executes or moves money (R-74)", () => {
  assert.ok(newRoutes.length >= 7);
  const forbidden =
    /propos|vote|veto|cancel|execut|contribut|donat|leave|claim|dissolve|spend|transfer|relay/i;
  for (const route of newRoutes) assert.doesNotMatch(route.url, forbidden, route.url);
});
