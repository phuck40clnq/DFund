import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { ClientError } from "./validation.js";
process.env.DEMO_LOCAL = "1";
process.env.NODE_ENV = "development";
process.env.DEMO_DATA_DIR = await mkdtemp(join(tmpdir(), "dfund-integration-"));
const { initializeDatabase, closeDatabase } = await import("./db.js");
const { publicClient } = await import("./chain.js");
const { registerAuthRoutes } = await import("./auth.js");
const { registerOrganizationRoutes } = await import("./organizations.js");
const { registerDraftRoutes } = await import("./drafts.js");
const { registerRequestRoutes } = await import("./requests.js");
await initializeDatabase();
const app = Fastify();
await app.register(cookie);
app.setErrorHandler((error, _request, reply) =>
  error instanceof ClientError
    ? reply.code(error.statusCode).send({ error: error.message })
    : reply.code(500).send({ error: String(error) }),
);
registerAuthRoutes(app);
registerOrganizationRoutes(app);
registerDraftRoutes(app, async (input) => ({
  ok: true,
  factory: input.fundAddress,
  kind: "legacy",
}));
registerRequestRoutes(app);
type Actor = { address: string; cookie: string };
const actors: Actor[] = [];
const fund = "0x0000000000000000000000000000000000000010";
let digest = "",
  paid = false;
const originalRead = publicClient.readContract;
publicClient.readContract = (async (input: { functionName: string; args?: readonly unknown[] }) => {
  switch (input.functionName) {
    case "isMember":
      return actors
        .slice(0, 2)
        .some((actor) => actor.address.toLowerCase() === String(input.args?.[0]).toLowerCase());
    case "treasuryVersion":
      return 2n;
    case "requestHash":
      return digest;
    case "getProposal":
      return { recipient: actors[2]?.address, amount: 25000000n, kind: 0 };
    case "state":
      return paid ? 4 : 0;
    default:
      throw new Error("Unexpected chain read: " + input.functionName);
  }
}) as typeof publicClient.readContract;
after(async () => {
  publicClient.readContract = originalRead;
  await app.close();
  await closeDatabase();
});
async function request(
  actor: Actor | undefined,
  method: "GET" | "POST" | "PATCH",
  url: string,
  payload?: Record<string, unknown>,
) {
  return app.inject({ method, url, payload, headers: actor ? { cookie: actor.cookie } : {} });
}
function ok(response: Awaited<ReturnType<typeof request>>) {
  assert.equal(response.statusCode, 200, response.body);
  return response.json();
}
// This covers real routes, password hashing, cookies and database transactions.
// Chain reads/deployment registration are controlled fixtures, not a live EVM run.
test("password account to organization, saved draft, activation, funding request and outcome", async () => {
  for (const username of ["organizer", "approver", "requester", "unrelated"]) {
    const result = await request(undefined, "POST", "/auth/register", {
      username,
      password: "Test passphrase 123!",
    });
    const data = ok(result);
    const session = result.cookies[0];
    assert.ok(session);
    actors.push({ address: data.user.address, cookie: `${session.name}=${session.value}` });
  }
  const [owner, council, member] = actors;
  assert.ok(owner && council && member);
  const org = ok(
    await request(owner, "POST", "/organizations", {
      name: "Study group",
      description: "Community learning",
    }),
  ).id;
  const orgInvite = ok(await request(owner, "POST", `/organizations/${org}/invites`)).token;
  ok(await request(member, "POST", `/organization-invites/${orgInvite}/accept`));
  const saved = ok(
    await request(owner, "POST", "/drafts", {
      name: "Learning fund",
      description: "Shared study materials",
      votingDuration: 86400,
      organizationId: org,
    }),
  );
  assert.equal(saved.status, "draft");
  assert.equal(ok(await request(owner, "GET", "/funds")).funds.length, 0);
  assert.equal(ok(await request(owner, "GET", `/drafts/${saved.id}`)).activation.ready, false);
  const invite = ok(await request(owner, "POST", `/drafts/${saved.id}/invites`)).inviteToken;
  ok(await request(council, "POST", `/invites/${invite}/accept`));
  assert.equal(ok(await request(owner, "GET", `/drafts/${saved.id}`)).activation.ready, true);
  ok(
    await request(owner, "POST", `/drafts/${saved.id}/deployed`, {
      fundAddress: fund,
      transactionHash: "0x" + "a".repeat(64),
    }),
  );
  assert.equal(ok(await request(member, "GET", "/funds")).funds[0].fund_address, fund);
  const directory = ok(await request(member, "GET", `/funds/${fund}/recipients`)).recipients;
  assert.deepEqual(directory.map((person: { username: string }) => person.username).sort(), [
    "approver",
    "organizer",
    "requester",
  ]);
  assert.equal(
    directory.find((person: { username: string }) => person.username === "requester").address,
    member.address,
  );
  assert.equal((await request(undefined, "GET", `/funds/${fund}/recipients`)).statusCode, 401);
  assert.equal((await request(actors[3], "GET", `/funds/${fund}/recipients`)).statusCode, 403);
  const item = ok(
    await request(member, "POST", `/funds/${fund}/requests`, {
      title: "Materials",
      details: "Books for participants",
      amount: "25",
      recipient: member.address,
    }),
  );
  assert.equal(
    (await request(member, "POST", `/requests/${item.id}/review`, { status: "ready" })).statusCode,
    403,
  );
  ok(
    await request(owner, "POST", `/requests/${item.id}/review`, {
      status: "changes_requested",
      note: "Add costs",
    }),
  );
  ok(
    await request(member, "PATCH", `/requests/${item.id}`, {
      details: "Books: 15 tUSD. Printing: 10 tUSD.",
    }),
  );
  ok(await request(owner, "POST", `/requests/${item.id}/review`, { status: "ready" }));
  digest = ok(await request(member, "GET", `/requests/${item.id}`)).request.digest;
  ok(await request(owner, "POST", `/requests/${item.id}/link`, { proposalId: "0" }));
  assert.equal(
    (
      await request(member, "POST", `/requests/${item.id}/result`, {
        result: "Materials delivered",
      })
    ).statusCode,
    400,
  );
  paid = true;
  ok(
    await request(member, "POST", `/requests/${item.id}/result`, { result: "Materials delivered" }),
  );
  assert.equal(
    ok(await request(owner, "GET", `/requests/${item.id}`)).request.result,
    "Materials delivered",
  );
  ok(await request(member, "POST", "/auth/logout", {}));
  assert.equal((await request(member, "GET", `/requests/${item.id}`)).statusCode, 401);
});
