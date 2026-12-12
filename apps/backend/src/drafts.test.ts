import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { getAddress } from "viem";
import { ClientError, hash } from "./validation.js";
import type { verifyFundDeployment } from "./chain.js";
process.env.NODE_ENV = "test";
process.env.DEMO_LOCAL = "1";
process.env.DEMO_DATA_DIR = await mkdtemp(join(tmpdir(), "dfund-drafts-"));
const { db, initializeDatabase, closeDatabase } = await import("./db.js");
const { registerDraftRoutes } = await import("./drafts.js");
const { registerRequestRoutes } = await import("./requests.js");
const { registerOrganizationRoutes } = await import("./organizations.js");
await initializeDatabase();
const owner = "0x0000000000000000000000000000000000000001",
  member = "0x0000000000000000000000000000000000000002",
  stranger = "0x0000000000000000000000000000000000000003",
  fund = "0x0000000000000000000000000000000000000010";
for (const address of [owner, member, stranger]) {
  await db.query("INSERT INTO users(address,display_name) VALUES($1,$1)", [address]);
  await db.query(
    "INSERT INTO sessions(token_hash,address,expires_at,auth_provider) VALUES($1,$2,now()+interval '1 hour','password')",
    [hash(address), address],
  );
}
let verifyCalls = 0,
  chainMatches = false;
let verificationGate: (() => Promise<void>) | undefined;
let verified: Parameters<typeof verifyFundDeployment>[0] | undefined;
const app = Fastify();
await app.register(cookie);
app.setErrorHandler((error, _request, reply) => {
  if (error instanceof ClientError)
    return reply.code(error.statusCode).send({ error: error.message });
  return reply.code(500).send({ error: String(error) });
});
registerDraftRoutes(app, async (input) => {
  verifyCalls++;
  verified = input;
  await verificationGate?.();
  return chainMatches
    ? { ok: true as const, factory: input.fundAddress, kind: "shared" as const }
    : { ok: false as const, factory: null, kind: null };
});
registerRequestRoutes(app);
registerOrganizationRoutes(app);
const call = (
  user: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  url: string,
  payload?: Record<string, unknown>,
) => app.inject({ method, url, payload, headers: { cookie: `dfund_session=${user}` } });
after(async () => {
  await app.close();
  await closeDatabase();
});
let id = "",
  invite = "";
const deployment = { fundAddress: fund, transactionHash: "0x" + "a".repeat(64) };
test("create immediately saves a private inactive fund without another approver or RPC", async () => {
  const created = await call(owner, "POST", "/drafts", {
    name: "Study fund",
    description: "Shared study resources",
    votingDuration: 86400,
  });
  assert.equal(created.statusCode, 200, created.body);
  assert.equal(created.json().status, "draft");
  id = created.json().id;
  const saved = await call(owner, "GET", `/drafts/${id}`);
  assert.equal(saved.json().draft.name, "Study fund");
  assert.equal(saved.json().draft.fund_address, null);
  assert.equal(saved.json().members.length, 1);
  assert.equal(saved.json().activation.ready, false);
  assert.ok(
    (await call(owner, "GET", "/drafts"))
      .json()
      .drafts.some((draft: { id: string }) => draft.id === id),
  );
  assert.equal((await call(owner, "GET", "/funds")).json().funds.length, 0);
  assert.equal(verifyCalls, 0);
});
test("a saved draft can be revisited, but other accounts cannot inspect or invite", async () => {
  assert.equal((await call(owner, "GET", `/drafts/${id}`)).statusCode, 200);
  assert.equal((await call(stranger, "GET", `/drafts/${id}`)).statusCode, 404);
  assert.equal((await call(stranger, "POST", `/drafts/${id}/invites`)).statusCode, 400);
  assert.equal((await call(stranger, "GET", "/drafts")).json().drafts.length, 0);
});

test("fund member counts include the community once, exclude pending invites and respect fund access", async (t) => {
  const organization = randomUUID();
  await db.query(
    "INSERT INTO organizations(id,name,description) VALUES($1,'Member count','Community')",
    [organization],
  );
  await db.query(
    "INSERT INTO organization_members(organization_id,address,role) VALUES($1,$2,'admin'),($1,$3,'member')",
    [organization, owner, member],
  );
  const created = await call(owner, "POST", "/drafts", {
    name: "Community participation",
    description: "Shared community resources",
    votingDuration: 86400,
    organizationId: organization,
  });
  assert.equal(created.statusCode, 200, created.body);
  const draftId = created.json().id;
  t.after(async () => {
    await db.query("DELETE FROM drafts WHERE id=$1", [draftId]);
    await db.query("DELETE FROM organization_members WHERE organization_id=$1", [organization]);
    await db.query("DELETE FROM organizations WHERE id=$1", [organization]);
  });
  const listedCount = async (route: "/drafts" | "/funds") => {
    const response = await call(owner, "GET", route);
    assert.equal(response.statusCode, 200, response.body);
    const items = route === "/drafts" ? response.json().drafts : response.json().funds;
    return items.find((row: { id: string }) => row.id === draftId)?.member_count;
  };
  // Organization membership alone does not participate in a private draft.
  assert.equal(await listedCount("/drafts"), 1);
  const acceptedInvite = (await call(owner, "POST", `/drafts/${draftId}/invites`)).json()
    .inviteToken;
  assert.equal((await call(stranger, "POST", `/invites/${acceptedInvite}/accept`)).statusCode, 200);
  await call(owner, "POST", `/drafts/${draftId}/invites`);
  assert.equal(await listedCount("/drafts"), 2);
  // Simulate an indexed active fund: owner has both roles; stranger is an external approver.
  await db.query("UPDATE drafts SET fund_address=$1 WHERE id=$2", [
    "0x0000000000000000000000000000000000000042",
    draftId,
  ]);
  assert.equal(await listedCount("/funds"), 3);
  const organizationView = await call(owner, "GET", `/organizations/${organization}`);
  assert.equal(organizationView.statusCode, 200, organizationView.body);
  assert.equal(
    organizationView.json().funds.find((row: { id: string }) => row.id === draftId).member_count,
    3,
  );
  await db.query(
    "INSERT INTO organization_members(organization_id,address,role) VALUES($1,$2,'member')",
    [organization, stranger],
  );
  assert.equal(await listedCount("/funds"), 3);
  await db.query("DELETE FROM organization_members WHERE organization_id=$1 AND address=$2", [
    organization,
    member,
  ]);
  assert.equal(await listedCount("/funds"), 2);
  assert.equal(
    (await call(member, "GET", "/funds"))
      .json()
      .funds.some((row: { id: string }) => row.id === draftId),
    false,
  );
});
// 05-app SC-02: a suggested level is sized to the real member count, so the draft remembers which
// level its rules came from (null: the creator set them by hand) and the page can resize them.
test("a draft remembers the suggested level of its rules; rules set by hand have none", async (t) => {
  const balanced = { largeSpendBps: 3000, largeThreshold: 2, timelock: 86400, vetoThreshold: 1 };
  const create = (policyPreset: unknown) =>
    call(owner, "POST", "/drafts", {
      name: "Level fund",
      description: "Suggested level",
      votingDuration: 86400,
      template: "club",
      policy: balanced,
      policyPreset,
    });
  assert.equal((await create("fast")).statusCode, 400);
  const created = await create("balanced");
  assert.equal(created.statusCode, 200, created.body);
  const draftId = created.json().id;
  t.after(() => db.query("DELETE FROM drafts WHERE id=$1", [draftId]));
  const level = async () =>
    (await call(owner, "GET", `/drafts/${draftId}`)).json().draft.policy_preset;
  assert.equal(await level(), "balanced");
  const patch = (body: Record<string, unknown>) =>
    call(owner, "PATCH", `/drafts/${draftId}/policy`, body);
  assert.equal((await patch({ ...balanced, timelock: 120, policyPreset: "demo" })).statusCode, 200);
  assert.equal(await level(), "demo");
  assert.equal((await patch({ ...balanced, policyPreset: "fast" })).statusCode, 400);
  assert.equal(await level(), "demo");
  assert.equal((await patch({ ...balanced, vetoThreshold: 2 })).statusCode, 200);
  assert.equal(await level(), null);
  const older = await create(undefined);
  t.after(() => db.query("DELETE FROM drafts WHERE id=$1", [older.json().id]));
  assert.equal(
    (await call(owner, "GET", `/drafts/${older.json().id}`)).json().draft.policy_preset,
    null,
  );
});
test("the policy_preset schema step runs again on start, keeps saved levels and rejects others", async (t) => {
  const created = await call(owner, "POST", "/drafts", {
    name: "Rerun fund",
    description: "Schema rerun",
    votingDuration: 86400,
    policyPreset: "simple",
  });
  assert.equal(created.statusCode, 200, created.body);
  const draftId = created.json().id;
  t.after(() => db.query("DELETE FROM drafts WHERE id=$1", [draftId]));
  // A draft without a level (NULL) is covered by the test above.
  await initializeDatabase();
  const after = await call(owner, "GET", `/drafts/${draftId}`);
  assert.equal(after.statusCode, 200, after.body);
  assert.equal(after.json().draft.policy_preset, "simple");
  await assert.rejects(
    db.query("UPDATE drafts SET policy_preset='fast' WHERE id=$1", [draftId]),
    /drafts_policy_preset_check/,
  );
});
test("fund and draft routes return EIP-55 addresses although the database stores lowercase", async (t) => {
  // Lowercase with hex letters, so the checksummed form differs.
  const fundAddress = "0xabcdef0000000000000000000000000000000044",
    factoryAddress = "0xfedcba0000000000000000000000000000000045";
  const created = await call(owner, "POST", "/drafts", {
    name: "Checksum fund",
    description: "Address format",
    votingDuration: 86400,
  });
  assert.equal(created.statusCode, 200, created.body);
  const draftId = created.json().id;
  t.after(() => db.query("DELETE FROM drafts WHERE id=$1", [draftId]));
  await db.query("UPDATE drafts SET fund_address=$1, factory_address=$2 WHERE id=$3", [
    fundAddress,
    factoryAddress,
    draftId,
  ]);
  type Row = { id: string; fund_address: string; factory_address: string; owner_address: string };
  const expected = {
    fund_address: getAddress(fundAddress),
    factory_address: getAddress(factoryAddress),
    owner_address: getAddress(owner),
  };
  const pick = (row: Row | undefined) => ({
    fund_address: row?.fund_address,
    factory_address: row?.factory_address,
    owner_address: row?.owner_address,
  });
  const funds = (await call(owner, "GET", "/funds")).json().funds as Row[];
  assert.deepEqual(pick(funds.find((row) => row.id === draftId)), expected);
  const drafts = (await call(owner, "GET", "/drafts")).json().drafts as Row[];
  assert.deepEqual(pick(drafts.find((row) => row.id === draftId)), expected);
  assert.deepEqual(pick((await call(owner, "GET", `/drafts/${draftId}`)).json().draft), expected);
});
test("inactive funds cannot activate or accept funding requests", async () => {
  assert.equal((await call(owner, "POST", `/drafts/${id}/deployed`, deployment)).statusCode, 400);
  assert.equal(verifyCalls, 0);
  assert.equal(
    (
      await call(owner, "POST", `/funds/${id}/requests`, {
        title: "Payment",
        amount: "1",
        recipient: owner,
      })
    ).statusCode,
    400,
  );
});
test("invitation acceptance makes setup ready; any remaining invite blocks activation", async () => {
  invite = (await call(owner, "POST", `/drafts/${id}/invites`)).json().inviteToken;
  assert.equal((await call(member, "POST", `/invites/${invite}/accept`)).statusCode, 200);
  assert.equal((await call(owner, "GET", `/drafts/${id}`)).json().activation.ready, true);
  const pending = (await call(owner, "POST", `/drafts/${id}/invites`)).json().inviteToken;
  assert.equal((await call(owner, "GET", `/drafts/${id}`)).json().activation.ready, false);
  assert.equal((await call(owner, "POST", `/drafts/${id}/deployed`, deployment)).statusCode, 400);
  assert.equal(verifyCalls, 0);
  assert.equal((await call(owner, "DELETE", `/drafts/${id}/invites/${pending}`)).statusCode, 200);
  assert.equal((await call(owner, "GET", `/drafts/${id}`)).json().activation.ready, true);
});
test("activation rejects invalid rules and requires matching on-chain verification", async () => {
  await db.query("UPDATE drafts SET threshold=1 WHERE id=$1", [id]);
  assert.equal((await call(owner, "GET", `/drafts/${id}`)).json().activation.ready, false);
  assert.equal((await call(owner, "POST", `/drafts/${id}/deployed`, deployment)).statusCode, 400);
  assert.equal(
    (await call(owner, "PATCH", `/drafts/${id}/threshold`, { threshold: 2 })).statusCode,
    200,
  );
  assert.equal(
    (await call(stranger, "POST", `/drafts/${id}/deployed`, deployment)).statusCode,
    400,
  );
  assert.equal(verifyCalls, 0);
  assert.equal((await call(owner, "POST", `/drafts/${id}/deployed`, deployment)).statusCode, 400);
  assert.equal(verifyCalls, 1);
  assert.equal((await call(owner, "GET", `/drafts/${id}`)).json().draft.fund_address, null);
  chainMatches = true;
  const activated = await call(owner, "POST", `/drafts/${id}/deployed`, deployment);
  assert.equal(activated.statusCode, 200, activated.body);
  assert.equal(activated.json().status, "active");
  assert.equal(verified?.owner.toLowerCase(), owner);
  assert.equal(verified?.threshold, 2);
  assert.deepEqual(verified?.members.map((value) => value.toLowerCase()).sort(), [owner, member]);
  assert.equal((await call(owner, "GET", "/funds")).json().funds.length, 1);
});
test("active funds cannot activate twice or change setup through draft routes", async () => {
  assert.equal((await call(owner, "POST", `/drafts/${id}/deployed`, deployment)).statusCode, 400);
  assert.equal((await call(owner, "POST", `/drafts/${id}/invites`)).statusCode, 400);
  assert.equal(
    (await call(owner, "PATCH", `/drafts/${id}/threshold`, { threshold: 2 })).statusCode,
    400,
  );
  assert.equal((await call(owner, "PATCH", `/drafts/${id}/policy`, {})).statusCode, 400);
  assert.equal((await call(owner, "GET", `/drafts/${id}`)).json().activation.ready, false);
});
test("organization linkage is saved with the draft and requires admin authority", async () => {
  const organization = randomUUID();
  await db.query(
    "INSERT INTO organizations(id,name,description) VALUES($1,'Group','Study group')",
    [organization],
  );
  await db.query(
    "INSERT INTO organization_members(organization_id,address,role) VALUES($1,$2,'admin'),($1,$3,'member')",
    [organization, owner, member],
  );
  const payload = {
    name: "Group fund",
    description: "Group resources",
    votingDuration: 86400,
    organizationId: organization,
  };
  assert.equal((await call(member, "POST", "/drafts", payload)).statusCode, 403);
  const created = await call(owner, "POST", "/drafts", payload);
  assert.equal(created.statusCode, 200, created.body);
  const saved = await call(owner, "GET", `/drafts/${created.json().id}`);
  assert.equal(saved.json().draft.organization_id, organization);
  assert.equal(saved.json().draft.fund_address, null);
});

async function readyDraft() {
  const created = await call(owner, "POST", "/drafts", {
    name: "Concurrent fund",
    description: "Shared study resources",
    votingDuration: 86400,
  });
  assert.equal(created.statusCode, 200, created.body);
  const draftId = created.json().id;
  const token = (await call(owner, "POST", `/drafts/${draftId}/invites`)).json().inviteToken;
  assert.equal((await call(member, "POST", `/invites/${token}/accept`)).statusCode, 200);
  return { draftId, invite: token };
}
test("only one concurrent activation starts; setup and invite acceptance are frozen until cancellation", async () => {
  const { draftId, invite } = await readyDraft();
  const url = `/drafts/${draftId}`;
  const attempts = await Promise.all([
    call(owner, "POST", url + "/activation"),
    call(owner, "POST", url + "/activation"),
  ]);
  assert.deepEqual(attempts.map((r) => r.statusCode).sort(), [200, 409]);
  const activationToken = attempts.find((r) => r.statusCode === 200)?.json().activationToken;
  assert.match(activationToken, /^[0-9a-f]{64}$/);
  const state = (await call(owner, "GET", url)).json();
  assert.equal(state.activation.inProgress, true);
  assert.equal(state.activation.ready, false);
  assert.equal(state.draft.activation_token_hash, undefined);
  assert.ok(!(await call(owner, "GET", "/drafts")).body.includes(hash(activationToken)));
  for (const [method, route, payload] of [
    ["POST", "/invites", undefined],
    ["DELETE", `/invites/${invite}`, undefined],
    ["PATCH", "/threshold", { threshold: 2 }],
    ["PATCH", "/policy", {}],
  ] as const)
    assert.equal((await call(owner, method, url + route, payload)).statusCode, 409);
  assert.equal((await call(stranger, "POST", `/invites/${invite}/accept`)).statusCode, 409);
  assert.equal((await call(owner, "POST", url + "/deployed", deployment)).statusCode, 409);
  assert.equal(
    (await call(owner, "DELETE", url + "/activation", { activationToken: "0".repeat(64) }))
      .statusCode,
    409,
  );
  assert.equal(
    (await call(stranger, "DELETE", url + "/activation", { activationToken })).statusCode,
    400,
  );
  const resumed = await call(owner, "POST", url + "/activation", { activationToken });
  assert.equal(resumed.statusCode, 200, resumed.body);
  assert.equal(resumed.json().activationToken, activationToken);
  assert.equal(
    (await call(owner, "DELETE", url + "/activation", { activationToken })).statusCode,
    200,
  );
  assert.equal((await call(owner, "GET", url)).json().activation.inProgress, false);
  assert.equal((await call(owner, "POST", url + "/invites")).statusCode, 200);
});
test("verification failure preserves the activation; successful registration serializes concurrent edits", async () => {
  const { draftId } = await readyDraft();
  const url = `/drafts/${draftId}`;
  const activationToken = (await call(owner, "POST", url + "/activation")).json().activationToken;
  const payload = {
    ...deployment,
    fundAddress: "0x0000000000000000000000000000000000000040",
    activationToken,
  };
  chainMatches = false;
  assert.equal((await call(owner, "POST", url + "/deployed", payload)).statusCode, 400);
  assert.equal((await call(owner, "GET", url)).json().activation.inProgress, true);
  let release!: () => void;
  let started!: () => void;
  const entered = new Promise<void>((resolve) => {
    started = resolve;
  });
  verificationGate = async () => {
    started();
    await new Promise<void>((resolve) => {
      release = resolve;
    });
  };
  chainMatches = true;
  const registration = call(owner, "POST", url + "/deployed", payload).then((r) => r);
  await entered;
  const edit = call(owner, "PATCH", url + "/threshold", { threshold: 2 }).then((r) => r);
  release();
  try {
    assert.equal((await registration).statusCode, 200);
    assert.equal((await edit).statusCode, 400);
    const state = (await call(owner, "GET", url)).json();
    assert.equal(state.draft.fund_address, payload.fundAddress);
    assert.equal(state.activation.inProgress, false);
    assert.equal((await call(owner, "POST", url + "/activation")).statusCode, 400);
  } finally {
    verificationGate = undefined;
  }
});
