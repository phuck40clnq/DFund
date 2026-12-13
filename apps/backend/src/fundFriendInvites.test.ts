import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import cookie from "@fastify/cookie";
import Fastify from "fastify";
import { ClientError, hash } from "./validation.js";

process.env.DEMO_LOCAL = "1";
process.env.RPC_URL = "http://127.0.0.1:1";
process.env.DEMO_DATA_DIR = await mkdtemp(join(tmpdir(), "dfund-fund-invites-"));
const { db, initializeDatabase, closeDatabase } = await import("./db.js");
const { registerFundFriendInviteRoutes } = await import("./fundFriendInvites.js");
const { registerDraftRoutes } = await import("./drafts.js");
const { requireFundMember } = await import("./helpers.js");
const app = Fastify();
await initializeDatabase();
await app.register(cookie);
app.setErrorHandler((error, _request, reply) => {
  if (error instanceof ClientError)
    return reply.code(error.statusCode).send({ error: error.message });
  return reply.code(500).send({ error: String(error) });
});
registerFundFriendInviteRoutes(app);
registerDraftRoutes(app);
app.get<{ Params: { address: string } }>("/test-fund/:address", async (request) => {
  await requireFundMember(request, request.params.address);
  return { ok: true };
});
after(async () => {
  await app.close();
  await closeDatabase();
});

const address = (id: number) => `0x${id.toString(16).padStart(40, "0")}`;
const call = (
  user: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  url: string,
  payload?: object,
) => app.inject({ method, url, payload, cookies: { dfund_session: user } });

test("only the creator invites friends, and acceptance grants access to just the invited fund", async () => {
  const [owner, friend, stranger] = [address(1), address(2), address(3)] as const;
  for (const [user, username] of [
    [owner, "alice"],
    [friend, "bobby"],
    [stranger, "charlie"],
  ] as const) {
    await db.query("INSERT INTO users(address,display_name) VALUES($1,$2)", [user, username]);
    await db.query(
      "INSERT INTO password_accounts(username,address,salt,password_hash,hash_version,wallet_cipher,wallet_iv,wallet_tag) VALUES($1,$2,'','',2,'','','')",
      [username, user],
    );
    await db.query(
      "INSERT INTO sessions(token_hash,address,expires_at,auth_provider) VALUES($1,$2,now()+interval '1 hour','password')",
      [hash(username), user],
    );
  }
  const organization = randomUUID();
  await db.query(
    "INSERT INTO organizations(id,name,description) VALUES($1,'Campus','Campus group')",
    [organization],
  );
  await db.query(
    "INSERT INTO organization_members(organization_id,address,role) VALUES($1,$2,'admin')",
    [organization, owner],
  );
  const fund = address(100),
    otherFund = address(101);
  for (const fundAddress of [fund, otherFund]) {
    await db.query(
      "INSERT INTO drafts(id,owner_address,name,description,threshold,voting_duration,fund_address,organization_id) VALUES($1,$2,'Study fund','Books',1,86400,$3,$4)",
      [randomUUID(), owner, fundAddress, organization],
    );
  }
  await db.query(
    "INSERT INTO friendships(id,sender,recipient,accepted_at) VALUES($1,$2,$3,now()),($4,$2,$5,NULL)",
    [randomUUID(), owner, friend, randomUUID(), stranger],
  );
  const outgoing = `/funds/${fund}/friend-invites`,
    incoming = "/fund-friend-invites";
  assert.equal((await call("bobby", "GET", outgoing)).statusCode, 403);
  assert.deepEqual((await call("alice", "GET", outgoing)).json().friends, [
    { username: "bobby", displayName: "bobby", pending: false },
  ]);
  assert.equal((await call("alice", "POST", outgoing, { username: "charlie" })).statusCode, 400);
  assert.equal((await call("bobby", "GET", `/test-fund/${fund}`)).statusCode, 403);
  const invite = async () => {
    const sent = await call("alice", "POST", outgoing, { username: "bobby" });
    assert.equal(sent.statusCode, 200, sent.body);
    return (await call("bobby", "GET", incoming)).json().invites[0].id as string;
  };
  const decline = await invite();
  assert.equal(
    (await call("bobby", "PATCH", `${incoming}/${decline}`, { action: "decline" })).statusCode,
    200,
  );
  const id = await invite();
  assert.equal((await call("alice", "POST", outgoing, { username: "bobby" })).statusCode, 409);
  assert.deepEqual((await call("charlie", "GET", incoming)).json().invites, []);
  assert.equal(
    (await call("charlie", "PATCH", `${incoming}/${id}`, { action: "accept" })).statusCode,
    404,
  );
  const concurrent = await Promise.all([
    call("bobby", "PATCH", `${incoming}/${id}`, { action: "accept" }),
    call("bobby", "PATCH", `${incoming}/${id}`, { action: "accept" }),
  ]);
  assert.deepEqual(concurrent.map(({ statusCode }) => statusCode).sort(), [200, 404]);
  assert.equal(concurrent.find(({ statusCode }) => statusCode === 200)?.json().fundAddress, fund);
  assert.deepEqual((await call("alice", "GET", outgoing)).json().friends, []);
  assert.equal((await call("bobby", "GET", `/test-fund/${fund}`)).statusCode, 200);
  assert.equal((await call("bobby", "GET", `/test-fund/${otherFund}`)).statusCode, 403);
  const funds = (await call("bobby", "GET", "/funds")).json().funds;
  assert.equal(funds.length, 1);
  assert.equal(funds[0].fund_address, fund);
  assert.equal(funds[0].member_count, 2);
  assert.deepEqual(
    (await db.query("SELECT 1 FROM draft_members WHERE address=$1", [friend])).rows,
    [],
  );
});

test("creator can invite accepted friends to a draft fund as approvers before activation", async () => {
  const [owner, friend1, friend2, stranger] = [
    address(11),
    address(12),
    address(13),
    address(14),
  ] as const;
  for (const [user, username] of [
    [owner, "alice2"],
    [friend1, "bobby2"],
    [friend2, "daisy2"],
    [stranger, "charlie2"],
  ] as const) {
    await db.query("INSERT INTO users(address,display_name) VALUES($1,$2)", [user, username]);
    await db.query(
      "INSERT INTO password_accounts(username,address,salt,password_hash,hash_version,wallet_cipher,wallet_iv,wallet_tag) VALUES($1,$2,'','',2,'','','')",
      [username, user],
    );
    await db.query(
      "INSERT INTO sessions(token_hash,address,expires_at,auth_provider) VALUES($1,$2,now()+interval '1 hour','password')",
      [hash(username), user],
    );
  }
  await db.query(
    "INSERT INTO friendships(id,sender,recipient,accepted_at) VALUES($1,$2,$3,now()),($4,$5,$2,now()),($6,$2,$7,NULL)",
    [randomUUID(), owner, friend1, randomUUID(), friend2, randomUUID(), stranger],
  );

  const created = await call("alice2", "POST", "/drafts", {
    name: "Reading circle",
    description: "Books for community study",
    votingDuration: 86400,
  });
  assert.equal(created.statusCode, 200, created.body);
  const draftId = created.json().id as string;
  const outgoing = `/drafts/${draftId}/friend-invites`;
  const incoming = "/fund-friend-invites";

  assert.equal((await call("bobby2", "GET", outgoing)).statusCode, 403);
  assert.equal((await call("bobby2", "POST", outgoing, { username: "daisy2" })).statusCode, 403);
  assert.deepEqual((await call("alice2", "GET", outgoing)).json().friends, [
    { username: "bobby2", displayName: "bobby2", pending: false },
    { username: "daisy2", displayName: "daisy2", pending: false },
  ]);
  assert.equal((await call("alice2", "POST", outgoing, { username: "charlie2" })).statusCode, 400);

  const sent = await call("alice2", "POST", outgoing, { username: "bobby2" });
  assert.equal(sent.statusCode, 200, sent.body);
  const inviteId = sent.json().id as string;
  assert.equal((await call("alice2", "POST", outgoing, { username: "bobby2" })).statusCode, 409);

  let draftState = (await call("alice2", "GET", `/drafts/${draftId}`)).json();
  assert.equal(draftState.activation.ready, false);
  assert.equal(draftState.friendInvites.length, 1);
  assert.equal(draftState.friendInvites[0].id, inviteId);
  assert.equal(draftState.friendInvites[0].username, "bobby2");

  const bobbyInbox = (await call("bobby2", "GET", incoming)).json().invites;
  assert.equal(bobbyInbox.length, 1);
  assert.equal(bobbyInbox[0].id, inviteId);
  assert.equal(bobbyInbox[0].role, "approver");
  assert.deepEqual((await call("charlie2", "GET", incoming)).json().invites, []);

  assert.equal((await call("alice2", "DELETE", `${outgoing}/${inviteId}`)).statusCode, 200);
  assert.deepEqual((await call("bobby2", "GET", incoming)).json().invites, []);
  const reSent = await call("alice2", "POST", outgoing, { username: "bobby2" });
  assert.equal(reSent.statusCode, 200, reSent.body);
  const declineId = reSent.json().id as string;
  assert.equal(
    (await call("bobby2", "PATCH", `${incoming}/${declineId}`, { action: "decline" })).statusCode,
    200,
  );

  const finalSent = await call("alice2", "POST", outgoing, { username: "bobby2" });
  assert.equal(finalSent.statusCode, 200, finalSent.body);
  const acceptId = finalSent.json().id as string;
  const concurrent = await Promise.all([
    call("bobby2", "PATCH", `${incoming}/${acceptId}`, { action: "accept" }),
    call("bobby2", "PATCH", `${incoming}/${acceptId}`, { action: "accept" }),
  ]);
  assert.deepEqual(concurrent.map(({ statusCode }) => statusCode).sort(), [200, 404]);
  assert.deepEqual(concurrent.find(({ statusCode }) => statusCode === 200)?.json(), {
    fundAddress: null,
    role: "approver",
  });

  draftState = (await call("alice2", "GET", `/drafts/${draftId}`)).json();
  assert.equal(
    draftState.members.filter((m: { accepted_at: string | null }) => m.accepted_at).length,
    2,
  );
  assert.deepEqual(draftState.friendInvites, []);
  assert.equal(draftState.activation.ready, true);
  assert.deepEqual((await call("alice2", "GET", outgoing)).json().friends, [
    { username: "daisy2", displayName: "daisy2", pending: false },
  ]);

  const daisyInvite = await call("alice2", "POST", outgoing, { username: "daisy2" });
  assert.equal(daisyInvite.statusCode, 200, daisyInvite.body);
  assert.equal((await call("alice2", "GET", `/drafts/${draftId}`)).json().activation.ready, false);
  const linkToken = (await call("alice2", "POST", `/drafts/${draftId}/invites`)).json()
    .inviteToken as string;
  assert.equal((await call("daisy2", "POST", `/invites/${linkToken}/accept`)).statusCode, 200);

  draftState = (await call("alice2", "GET", `/drafts/${draftId}`)).json();
  assert.equal(
    draftState.members.filter((m: { accepted_at: string | null }) => m.accepted_at).length,
    3,
  );
  assert.deepEqual(draftState.friendInvites, []);
  assert.equal(draftState.activation.ready, true);

  await db.query("UPDATE drafts SET fund_address=$1 WHERE id=$2", [address(200), draftId]);
  assert.equal((await call("alice2", "GET", outgoing)).statusCode, 400);
  assert.equal((await call("alice2", "POST", outgoing, { username: "daisy2" })).statusCode, 400);
});

test("a MetaMask-only friend is invited by username; one with no username yet is not offered", async () => {
  const [owner, named, unnamed] = [address(21), address(22), address(23)] as const;
  await db.query(
    "INSERT INTO users(address,display_name) VALUES($1,'alice3'),($2,'Mai'),($3,'Old')",
    [owner, named, unnamed],
  );
  await db.query(
    "INSERT INTO password_accounts(username,address,salt,password_hash,hash_version,wallet_cipher,wallet_iv,wallet_tag) VALUES('alice3',$1,'','',2,'','','')",
    [owner],
  );
  await db.query("INSERT INTO wallet_usernames(username,address) VALUES('mai_wallet',$1)", [named]);
  for (const [user, token] of [
    [owner, "alice3"],
    [named, "mai_wallet"],
  ] as const)
    await db.query(
      "INSERT INTO sessions(token_hash,address,expires_at,auth_provider) VALUES($1,$2,now()+interval '1 hour','password')",
      [hash(token), user],
    );
  await db.query(
    "INSERT INTO friendships(id,sender,recipient,accepted_at) VALUES($1,$2,$3,now()),($4,$5,$2,now())",
    [randomUUID(), owner, named, randomUUID(), unnamed],
  );
  const fund = address(300),
    fundDraft = randomUUID();
  await db.query(
    "INSERT INTO drafts(id,owner_address,name,description,threshold,voting_duration,fund_address) VALUES($1,$2,'Trip','Bus',1,86400,$3)",
    [fundDraft, owner, fund],
  );
  await db.query("INSERT INTO fund_community_members(draft_id,address) VALUES($1,$2)", [
    fundDraft,
    owner,
  ]);
  const offered = [{ username: "mai_wallet", displayName: "Mai", pending: false }];
  const toFund = `/funds/${fund}/friend-invites`;
  assert.deepEqual((await call("alice3", "GET", toFund)).json().friends, offered);
  const sent = await call("alice3", "POST", toFund, { username: "MAI_WALLET" });
  assert.equal(sent.statusCode, 200, sent.body);
  assert.equal((await call("mai_wallet", "GET", "/fund-friend-invites")).json().invites.length, 1);

  const draft = await call("alice3", "POST", "/drafts", {
    name: "Picnic",
    description: "Food for the picnic",
    votingDuration: 86400,
  });
  assert.equal(draft.statusCode, 200, draft.body);
  const toDraft = `/drafts/${draft.json().id}/friend-invites`;
  assert.deepEqual((await call("alice3", "GET", toDraft)).json().friends, offered);
  const approver = await call("alice3", "POST", toDraft, { username: "mai_wallet" });
  assert.equal(approver.statusCode, 200, approver.body);
  const state = (await call("alice3", "GET", `/drafts/${draft.json().id}`)).json();
  assert.equal(state.friendInvites[0].username, "mai_wallet");
});
