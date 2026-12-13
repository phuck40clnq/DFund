process.env.NODE_ENV = "test";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { mnemonicToAccount } from "viem/accounts";

process.env.DEMO_LOCAL = "1";
process.env.FACTORY_ADDRESS = "0x0000000000000000000000000000000000000020";
delete process.env.RELAYER_PRIVATE_KEY;
process.env.DEMO_DATA_DIR = await mkdtemp(join(tmpdir(), "dfund-workflow-"));
const { db, initializeDatabase, closeDatabase } = await import("./db.js");
const { hash, ClientError } = await import("./validation.js");
const { publicClient } = await import("./chain.js");
const { registerOrganizationRoutes } = await import("./organizations.js");
const { registerRequestRoutes } = await import("./requests.js");
const { registerTestFundingRoutes } = await import("./testFunding.js");
const { registerEvidenceRoutes } = await import("./evidence.js");
const admin = "0x0000000000000000000000000000000000000001",
  member = "0x0000000000000000000000000000000000000002",
  outsider = "0x0000000000000000000000000000000000000003",
  fund = "0x0000000000000000000000000000000000000010";
const originalRead = publicClient.readContract;
let expectedHash = "0x" + "0".repeat(64),
  executed = false;
const sponsor = mnemonicToAccount("test test test test test test test test test test test junk", {
  addressIndex: 9,
}).address;
let issuer = sponsor;
let creditedReads = 0;
publicClient.readContract = (async (input: { functionName: string; args?: readonly unknown[] }) => {
  switch (input.functionName) {
    case "isMember":
      return String(input.args?.[0]).toLowerCase() === admin;
    case "treasuryVersion":
      return 2n;
    case "requestHash":
      return expectedHash;
    case "getProposal":
      return { recipient: member, amount: 25000000n, kind: 0 };
    case "state":
      return executed ? 4 : 0;
    case "token":
      return "0x0000000000000000000000000000000000000030";
    case "issuer":
      return issuer;
    case "credited":
      creditedReads += 1;
      return true; // The chain succeeded before a previous database save failed.
    default:
      throw new Error("Unexpected RPC call: " + input.functionName);
  }
}) as typeof publicClient.readContract;
await initializeDatabase();
const app = Fastify();
await app.register(cookie);
app.setErrorHandler((error, _req, reply) => {
  if (error instanceof ClientError)
    return reply.code(error.statusCode).send({ error: error.message });
  return reply.code(500).send({ error: String(error) });
});
registerOrganizationRoutes(app);
registerRequestRoutes(app);
registerTestFundingRoutes(app);
registerEvidenceRoutes(app);
for (const [index, address] of [admin, member, outsider].entries()) {
  await db.query("INSERT INTO users(address,display_name) VALUES($1,$2)", [
    address,
    ["Alex", "Blake", "Casey"][index],
  ]);
  await db.query(
    "INSERT INTO sessions(token_hash,address,expires_at,auth_provider) VALUES($1,$2,now()+interval '1 hour','password')",
    [hash(address), address],
  );
}
const call = (
  user: string,
  method: "GET" | "POST" | "PATCH",
  url: string,
  payload?: Record<string, unknown>,
) => app.inject({ method, url, payload, headers: { cookie: `dfund_session=${user}` } });
after(async () => {
  publicClient.readContract = originalRead;
  await app.close();
  await closeDatabase();
});

test("organization membership, request review and immutable on-chain linking", async () => {
  const created = await call(admin, "POST", "/organizations", {
    name: "Learning community",
    description: "Shared learning resources",
  });
  assert.equal(created.statusCode, 200, created.body);
  const org = created.json().id;
  assert.equal((await call(outsider, "GET", `/organizations/${org}`)).statusCode, 403);
  const invited = await call(admin, "POST", `/organizations/${org}/invites`);
  const token = invited.json().token;
  assert.equal(
    (await call(member, "POST", `/organization-invites/${token}/accept`)).statusCode,
    200,
  );
  assert.equal(
    (await call(outsider, "POST", `/organization-invites/${token}/accept`)).statusCode,
    400,
  );
  assert.equal((await call(member, "POST", `/organizations/${org}/invites`)).statusCode, 403);
  await db.query(
    "INSERT INTO drafts(id,owner_address,name,description,threshold,voting_duration,fund_address,organization_id) VALUES($1,$2,'Fund','Learning',2,86400,$3,$4)",
    [randomUUID(), admin, fund, org],
  );
  const submitted = await call(member, "POST", `/funds/${fund}/requests`, {
    title: "Books",
    details: "Shared learning materials for the group",
    recipient: member,
    amount: "25",
  });
  assert.equal(
    (
      await call(member, "POST", `/funds/${fund}/evidence`, {
        name: "receipt.txt",
        mimeType: "text/plain",
        data: "SGVsbG8=",
      })
    ).statusCode,
    403,
  );
  assert.equal(submitted.statusCode, 200, submitted.body);
  const id = submitted.json().id;
  assert.equal((await call(outsider, "GET", `/requests/${id}`)).statusCode, 403);
  assert.equal(
    (await call(member, "POST", `/requests/${id}/review`, { status: "ready" })).statusCode,
    403,
  );
  assert.equal(
    (
      await call(admin, "POST", `/requests/${id}/review`, {
        status: "changes_requested",
        note: "Add a breakdown",
      })
    ).statusCode,
    200,
  );
  assert.equal(
    (
      await call(member, "PATCH", `/requests/${id}`, {
        details: "Books: 15 tUSD. Materials: 10 tUSD.",
      })
    ).statusCode,
    200,
  );
  assert.equal(
    (await call(admin, "POST", `/requests/${id}/review`, { status: "ready" })).statusCode,
    200,
  );
  assert.equal(
    (
      await call(member, "PATCH", `/requests/${id}`, {
        details: "Attempt to change approved details",
      })
    ).statusCode,
    403,
  );
  assert.equal(
    (await call(admin, "POST", `/requests/${id}/link`, { proposalId: "0" })).statusCode,
    400,
  );
  expectedHash = (await call(member, "GET", `/requests/${id}`)).json().request.digest;
  await db.query("UPDATE funding_requests SET details='Altered after review' WHERE id=$1", [id]);
  assert.equal(
    (await call(admin, "POST", `/requests/${id}/link`, { proposalId: "0" })).statusCode,
    400,
  );
  await db.query(
    "UPDATE funding_requests SET details='Books: 15 tUSD. Materials: 10 tUSD.' WHERE id=$1",
    [id],
  );
  assert.equal(
    (await call(admin, "POST", `/requests/${id}/link`, { proposalId: "0" })).statusCode,
    200,
  );
  const proposalRequest = `/funds/${fund}/proposals/0/request`;
  assert.equal((await call(admin, "GET", proposalRequest)).json().request.id, id);
  assert.equal((await call(outsider, "GET", proposalRequest)).statusCode, 403);
  assert.equal(
    (
      await call(member, "POST", `/requests/${id}/result`, {
        result: "The workshop was completed.",
      })
    ).statusCode,
    400,
  );
  executed = true;
  assert.equal(
    (
      await call(member, "POST", `/requests/${id}/result`, {
        result: "The workshop was completed.",
      })
    ).statusCode,
    200,
  );
  assert.equal(
    (
      await call(member, "POST", `/requests/${id}/comments`, {
        body: "Receipts will be attached to the proposal.",
      })
    ).statusCode,
    200,
  );
  const saved = (await call(admin, "GET", `/requests/${id}`)).json();
  assert.equal(saved.comments.length, 1);
  assert.equal(saved.request.version, 2);
  assert.equal(saved.proposalState, 4);
  await db.query("DELETE FROM organization_members WHERE organization_id=$1 AND address=$2", [
    org,
    member,
  ]);
  assert.equal(
    (
      await call(member, "POST", `/requests/${id}/result`, {
        result: "Attempt after losing organization access",
      })
    ).statusCode,
    403,
  );
});

test("declined and pending demo payments never issue tokens and retries are idempotent", async () => {
  for (const scenario of ["declined", "pending"]) {
    const key = randomUUID();
    const first = await call(member, "POST", "/test-funding", { key, scenario, amount: 100 });
    assert.equal(first.statusCode, 200, first.body);
    assert.equal(first.json().status, scenario);
    const retry = await call(member, "POST", "/test-funding", { key, scenario, amount: 100 });
    assert.equal(retry.json().paymentId, first.json().paymentId);
    assert.equal(
      (await call(member, "POST", "/test-funding", { key, scenario, amount: 200 })).statusCode,
      409,
    );
  }
});

test("test funding rejects a wrong issuer and recovers a credit without minting again", async () => {
  const key = randomUUID();
  issuer = admin;
  const wrongIssuer = await call(member, "POST", "/test-funding", {
    key,
    scenario: "success",
    amount: 100,
  });
  assert.equal(wrongIssuer.statusCode, 503, wrongIssuer.body);
  assert.equal(creditedReads, 0);
  issuer = sponsor;
  const recovered = await call(member, "POST", "/test-funding", {
    key,
    scenario: "success",
    amount: 100,
  });
  assert.equal(recovered.statusCode, 200, recovered.body);
  assert.equal(recovered.json().status, "credited");
  assert.equal(creditedReads, 1);
  const retry = await call(member, "POST", "/test-funding", {
    key,
    scenario: "success",
    amount: 100,
  });
  assert.equal(retry.json().paymentId, recovered.json().paymentId);
  assert.equal(creditedReads, 1, "A completed payment does not send or check another credit");
  assert.equal(
    (await call(outsider, "POST", "/test-funding", { key, scenario: "success", amount: 100 }))
      .statusCode,
    409,
  );
});

test("concurrent top-ups reserve at most ten hourly slots and retries reuse their slot", async () => {
  const user = "0x0000000000000000000000000000000000000041";
  await db.query("INSERT INTO users(address,display_name) VALUES($1,'Quota check')", [user]);
  await db.query(
    "INSERT INTO sessions(token_hash,address,expires_at,auth_provider) VALUES($1,$2,now()+interval '1 hour','password')",
    [hash(user), user],
  );
  const keys = Array.from({ length: 12 }, () => randomUUID());
  const responses = await Promise.all(
    keys.map((key) =>
      call(user, "POST", "/test-funding", { key, amount: 50, scenario: "declined" }),
    ),
  );
  assert.equal(responses.filter((response) => response.statusCode === 200).length, 10);
  assert.equal(responses.filter((response) => response.statusCode === 429).length, 2);
  const accepted = responses.findIndex((response) => response.statusCode === 200);
  const retry = await call(user, "POST", "/test-funding", {
    key: keys[accepted],
    amount: 50,
    scenario: "declined",
  });
  assert.equal(retry.statusCode, 200, retry.body);
  assert.equal(retry.json().paymentId, responses[accepted]?.json().paymentId);
  assert.equal(
    (
      await call(user, "POST", "/test-funding", {
        key: keys[accepted],
        amount: 100,
        scenario: "declined",
      })
    ).statusCode,
    409,
  );
  const count = await db.query<{ count: string }>(
    "SELECT count(*) FROM test_payments WHERE address=$1",
    [user],
  );
  assert.equal(Number(count.rows[0]?.count), 10);
});

test("concurrent requests cannot reuse a payment key with different details", async () => {
  const key = randomUUID();
  const responses = await Promise.all([
    call(admin, "POST", "/test-funding", { key, amount: 50, scenario: "declined" }),
    call(admin, "POST", "/test-funding", { key, amount: 100, scenario: "pending" }),
  ]);
  assert.deepEqual(responses.map((response) => response.statusCode).sort(), [200, 409]);
});
