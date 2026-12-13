import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import cookie from "@fastify/cookie";
import Fastify from "fastify";
import { ClientError, hash } from "./validation.js";

test("friendship requests require consent, stay private and allow only one relationship per pair", async (t) => {
  process.env.DEMO_LOCAL = "1";
  process.env.DEMO_DATA_DIR = await mkdtemp(join(tmpdir(), "dfund-friends-"));
  const { db, initializeDatabase, closeDatabase } = await import("./db.js");
  const { registerFriendshipRoutes } = await import("./friendships.js");
  const app = Fastify();
  t.after(async () => {
    await app.close();
    await closeDatabase();
  });
  await initializeDatabase();
  await app.register(cookie);
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ClientError)
      return reply.code(error.statusCode).send({ error: error.message });
    return reply.code(500).send({ error: String(error) });
  });
  registerFriendshipRoutes(app);

  for (const [index, username] of ["alice", "bobby", "charlie"].entries()) {
    const address = "0x" + String(index + 1).padStart(40, "0");
    await db.query("INSERT INTO users(address,display_name) VALUES($1,$2)", [address, username]);
    await db.query(
      "INSERT INTO password_accounts(username,address,salt,password_hash,hash_version,wallet_cipher,wallet_iv,wallet_tag) VALUES($1,$2,'','',2,'','','')",
      [username, address],
    );
    await db.query(
      "INSERT INTO sessions(token_hash,address,expires_at,auth_provider) VALUES($1,$2,now()+interval '1 hour','password')",
      [hash(username), address],
    );
  }
  const base = "/friendships";
  const call = (user: string, method: "GET" | "POST" | "PATCH", url: string, payload?: object) =>
    app.inject({ method, url, payload, cookies: user ? { dfund_session: user } : {} });
  const send = (user: string, username: string) => call(user, "POST", base, { username });
  const act = (user: string, id: string, action: string) =>
    call(user, "PATCH", `${base}/${id}`, { action });
  const list = async (user: string) => {
    const response = await call(user, "GET", base);
    assert.equal(response.statusCode, 200, response.body);
    return response.json().relationships;
  };
  const create = async () => {
    const response = await send("alice", "bobby");
    assert.equal(response.statusCode, 200, response.body);
    return response.json().id as string;
  };

  assert.equal((await call("", "GET", base)).statusCode, 401);
  assert.equal((await call("", "GET", `${base}/search?username=bobby`)).statusCode, 401);
  const lookup = await call("alice", "GET", `${base}/search?username=BoBbY`);
  assert.deepEqual(lookup.json(), { person: { username: "bobby", displayName: "bobby" } });
  assert.deepEqual((await call("alice", "GET", `${base}/search?username=alice`)).json(), {
    person: null,
  });
  assert.equal((await send("alice", "alice")).statusCode, 400);
  assert.equal((await send("alice", "missing")).statusCode, 404);

  const id = await create();
  assert.deepEqual(await list("alice"), [
    { id, username: "bobby", displayName: "bobby", status: "outgoing" },
  ]);
  assert.deepEqual(await list("bobby"), [
    { id, username: "alice", displayName: "alice", status: "incoming" },
  ]);
  assert.deepEqual(await list("charlie"), []);
  assert.equal((await send("bobby", "alice")).statusCode, 409);
  assert.equal((await act("alice", id, "accept")).statusCode, 404);
  assert.equal((await act("charlie", id, "accept")).statusCode, 404);
  assert.equal((await act("bobby", id, "accept")).statusCode, 200);
  assert.equal((await act("alice", id, "cancel")).statusCode, 404);
  assert.equal((await act("bobby", id, "decline")).statusCode, 404);
  assert.equal((await list("alice"))[0].status, "friend");
  assert.equal((await list("bobby"))[0].status, "friend");
  assert.equal((await act("charlie", id, "remove")).statusCode, 404);
  assert.equal((await act("bobby", id, "remove")).statusCode, 200);
  assert.deepEqual(await list("alice"), []);

  assert.equal((await act("alice", await create(), "cancel")).statusCode, 200);
  assert.equal((await act("bobby", await create(), "decline")).statusCode, 200);
  assert.deepEqual(await list("bobby"), []);
  const competing = await Promise.all([send("alice", "bobby"), send("bobby", "alice")]);
  assert.deepEqual(competing.map((response) => response.statusCode).sort(), [200, 409]);
  assert.equal((await list("alice")).length, 1);
  assert.equal((await list("bobby")).length, 1);

  // A MetaMask-only account (A6) is found and listed by its username like a password account.
  const wallet = "0x" + "4".padStart(40, "0");
  await db.query("INSERT INTO users(address,display_name) VALUES($1,'Dora Nguyen')", [wallet]);
  await db.query("INSERT INTO wallet_usernames(username,address) VALUES('dora',$1)", [wallet]);
  await db.query(
    "INSERT INTO sessions(token_hash,address,expires_at,auth_provider) VALUES($1,$2,now()+interval '1 hour','wallet')",
    [hash("dora"), wallet],
  );
  assert.deepEqual((await call("alice", "GET", `${base}/search?username=DORA`)).json(), {
    person: { username: "dora", displayName: "Dora Nguyen" },
  });
  const toDora = await send("alice", "dora");
  assert.equal(toDora.statusCode, 200, toDora.body);
  const doraId = toDora.json().id as string;
  assert.deepEqual(
    (await list("alice")).find((row: { id: string }) => row.id === doraId),
    { id: doraId, username: "dora", displayName: "Dora Nguyen", status: "outgoing" },
  );
  assert.deepEqual(await list("dora"), [
    { id: doraId, username: "alice", displayName: "alice", status: "incoming" },
  ]);
  assert.equal((await act("dora", doraId, "accept")).statusCode, 200);
});
