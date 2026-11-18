import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { privateKeyToAccount } from "viem/accounts";
import type { Hex } from "viem";
import { ClientError, hash } from "./validation.js";
process.env.NODE_ENV = "development";
process.env.DEMO_LOCAL = "1";
process.env.DEMO_DATA_DIR = await mkdtemp(join(tmpdir(), "dfund-password-auth-"));
const { db, initializeDatabase, closeDatabase } = await import("./db.js");
const { registerAuthRoutes } = await import("./auth.js");
await initializeDatabase();
const app = Fastify();
await app.register(cookie);
app.setErrorHandler((error, _req, reply) => {
  if (error instanceof ClientError)
    return reply.code(error.statusCode).send({ error: error.message });
  return reply.code(500).send({ error: String(error) });
});
registerAuthRoutes(app);
after(async () => {
  await app.close();
  await closeDatabase();
});
const password = "My secret passphrase!";
const call = (url: string, username: unknown, password: unknown) =>
  app.inject({ method: "POST", url, payload: { username, password } });
let address = "",
  privateKey = "",
  sessionCookie = "";
test("registration stores a salted hash and encrypted wallet", async () => {
  const result = await call("/auth/register", "Long_123", password);
  assert.equal(result.statusCode, 200, result.body);
  address = result.json().user.address;
  privateKey = result.json().privateKey;
  assert.equal(result.json().user.username, "long_123");
  assert.equal(privateKeyToAccount(privateKey as Hex).address.toLowerCase(), address);
  const cookie = result.cookies[0];
  assert.ok(cookie);
  assert.equal(cookie.httpOnly, true);
  sessionCookie = `${cookie.name}=${cookie.value}`;
  assert.equal(result.headers["cache-control"], "no-store");
  const saved = await db.query("SELECT * FROM password_accounts WHERE username='long_123'");
  const row = JSON.stringify(saved.rows[0]);
  assert.ok(!row.includes(password));
  assert.ok(!row.includes(privateKey));
});
test("duplicate usernames ignore case and do not create orphan users", async () => {
  const before = await db.query("SELECT count(*) AS count FROM users");
  assert.equal((await call("/auth/register", "LONG_123", password)).statusCode, 409);
  assert.deepEqual((await db.query("SELECT count(*) AS count FROM users")).rows, before.rows);
});
test("sign-in recovers the same wallet and rotates the browser session", async () => {
  const result = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: { cookie: sessionCookie },
    payload: { username: "LONG_123", password },
  });
  assert.equal(result.statusCode, 200, result.body);
  assert.equal(result.json().privateKey, privateKey);
  assert.equal(
    (await app.inject({ url: "/me", headers: { cookie: sessionCookie } })).json().user,
    null,
  );
  const cookie = result.cookies[0];
  assert.ok(cookie);
  sessionCookie = `${cookie.name}=${cookie.value}`;
  const me = await app.inject({ url: "/me", headers: { cookie: sessionCookie } });
  assert.equal(me.json().user.username, "long_123");
  assert.ok(!me.body.includes(privateKey));
});
test("a restored cookie reads the account without exposing the wallet; unlock is account-scoped", async () => {
  assert.equal(
    (await app.inject({ method: "POST", url: "/auth/unlock", payload: { password } })).statusCode,
    401,
  );
  const wrong = await app.inject({
    method: "POST",
    url: "/auth/unlock",
    headers: { cookie: sessionCookie },
    payload: { password: "wrongpassword" },
  });
  assert.equal(wrong.statusCode, 401);
  const unlocked = await app.inject({
    method: "POST",
    url: "/auth/unlock",
    headers: { cookie: sessionCookie },
    payload: {
      password,
      username: "another_user",
      address: "0x0000000000000000000000000000000000000002",
    },
  });
  assert.equal(unlocked.statusCode, 200, unlocked.body);
  assert.equal(unlocked.json().privateKey, privateKey);
  assert.equal(unlocked.cookies.length, 0);
  assert.equal(unlocked.headers["cache-control"], "no-store");
  const me = await app.inject({ url: "/me", headers: { cookie: sessionCookie } });
  assert.equal(me.json().user.address.toLowerCase(), address);
  assert.ok(!me.body.includes(privateKey));
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/auth/unlock",
        headers: { cookie: sessionCookie },
        payload: { password: "short" },
      })
    ).statusCode,
    400,
  );
});
test("wrong passwords and unknown usernames have identical errors", async () => {
  const wrong = await call("/auth/login", "long_123", "wrongpassword");
  const unknown = await call("/auth/login", "not_registered", password);
  assert.equal(wrong.statusCode, 401);
  assert.equal(unknown.statusCode, 401);
  assert.deepEqual(wrong.json(), unknown.json());
});
test("invalid usernames and short or oversized passwords are rejected", async () => {
  for (const [username, pw] of [
    ["ab", password],
    ["a b", password],
    ["valid", "short"],
    ["valid", "a".repeat(129)],
    [{}, password],
  ])
    assert.equal((await call("/auth/register", username, pw)).statusCode, 400);
});
test("legacy sessions and removed Google/wallet routes cannot authenticate", async () => {
  await db.query(
    "INSERT INTO sessions(token_hash,address,expires_at,auth_provider) VALUES($1,$2,now()+interval '1 hour','google')",
    [hash("legacy"), address],
  );
  assert.equal(
    (await app.inject({ url: "/me", headers: { cookie: "dfund_session=legacy" } })).json().user,
    null,
  );
  for (const url of ["/auth/google", "/auth/challenge", "/auth/verify"])
    assert.equal((await app.inject({ method: "POST", url, payload: {} })).statusCode, 404);
});
test("logout revokes the session; another user gets a different wallet", async () => {
  await app.inject({ method: "POST", url: "/auth/logout", headers: { cookie: sessionCookie } });
  assert.equal(
    (await app.inject({ url: "/me", headers: { cookie: sessionCookie } })).json().user,
    null,
  );
  const second = await call("/auth/register", "second_user", password);
  assert.equal(second.statusCode, 200, second.body);
  assert.notEqual(second.json().user.address, address);
});
test("local gas requires a session and only funds that account", async () => {
  const signed = await call("/auth/login", "long_123", password);
  const cookie = signed.cookies[0];
  assert.ok(cookie);
  const { publicClient } = await import("./chain.js");
  const originalBalance = publicClient.getBalance,
    originalRequest = publicClient.request;
  let params: unknown[] = [];
  publicClient.getBalance = (async () => 0n) as typeof publicClient.getBalance;
  publicClient.request = (async (args: { params: unknown[] }) => {
    params = args.params;
    return null;
  }) as typeof publicClient.request;
  try {
    assert.equal((await app.inject({ method: "POST", url: "/wallet/local-gas" })).statusCode, 401);
    const result = await app.inject({
      method: "POST",
      url: "/wallet/local-gas",
      headers: { cookie: `${cookie.name}=${cookie.value}` },
      payload: { address: "0x0000000000000000000000000000000000000002" },
    });
    assert.equal(result.statusCode, 200, result.body);
    assert.equal(String(params[0]).toLowerCase(), address);
  } finally {
    publicClient.getBalance = originalBalance;
    publicClient.request = originalRequest;
  }
});
test("authentication attempts are rate limited", async () => {
  let response;
  for (let i = 0; i < 22; i++) response = await call("/auth/login", "invalid", "short");
  assert.equal(response?.statusCode, 429);
});

test("shared HTTPS demo uses a secure same-origin session cookie", async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousServeWeb = process.env.SERVE_WEB;
  const shared = Fastify();
  try {
    process.env.NODE_ENV = "production";
    process.env.SERVE_WEB = "1";
    await shared.register(cookie);
    registerAuthRoutes(shared);
    const result = await shared.inject({
      method: "POST",
      url: "/auth/login",
      payload: { username: "long_123", password },
    });
    assert.equal(result.statusCode, 200);
    const session = result.cookies[0];
    assert.ok(session);
    assert.equal(session.secure, true);
    assert.equal(session.httpOnly, true);
    assert.equal(session.sameSite, "Lax");
    const restored = await shared.inject({
      method: "GET",
      url: "/me",
      headers: { cookie: `${session.name}=${session.value}` },
    });
    assert.equal(restored.json().user.username, "long_123");
  } finally {
    await shared.close();
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousServeWeb === undefined) delete process.env.SERVE_WEB;
    else process.env.SERVE_WEB = previousServeWeb;
  }
});

test("new passwords require English characters while existing Unicode passwords still sign in", async () => {
  const english = Fastify();
  await english.register(cookie);
  english.setErrorHandler((error, _req, reply) =>
    error instanceof ClientError
      ? reply.code(error.statusCode).send({ error: error.message })
      : reply.code(500).send({ error: "Unexpected error" }),
  );
  registerAuthRoutes(english);
  const oldPassword = "Mật khẩu cũ 123!";
  try {
    const rejected = await english.inject({
      method: "POST",
      url: "/auth/register",
      payload: { username: "english_only", password: oldPassword },
    });
    assert.equal(rejected.statusCode, 400);
    assert.match(rejected.json().error, /English/);
    assert.equal(
      (await db.query("SELECT * FROM password_accounts WHERE username='english_only'")).rows.length,
      0,
    );
    const { protectWallet } = await import("./passwords.js");
    const key = ("0x" + "2".repeat(64)) as Hex;
    const oldAddress = privateKeyToAccount(key).address.toLowerCase();
    const saved = await protectWallet(oldPassword, key, oldAddress);
    await db.query("INSERT INTO users(address,display_name) VALUES($1,$2)", [
      oldAddress,
      "older_user",
    ]);
    await db.query(
      "INSERT INTO password_accounts(username,address,salt,password_hash,wallet_cipher,wallet_iv,wallet_tag) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        "older_user",
        oldAddress,
        saved.salt,
        saved.password_hash,
        saved.wallet_cipher,
        saved.wallet_iv,
        saved.wallet_tag,
      ],
    );
    const login = await english.inject({
      method: "POST",
      url: "/auth/login",
      payload: { username: "older_user", password: oldPassword },
    });
    assert.equal(login.statusCode, 200);
    assert.equal(login.json().privateKey, key);
    const session = login.cookies[0];
    assert.ok(session);
    const unlocked = await english.inject({
      method: "POST",
      url: "/auth/unlock",
      headers: { cookie: `${session.name}=${session.value}` },
      payload: { password: oldPassword },
    });
    assert.equal(unlocked.statusCode, 200);
    assert.equal(unlocked.json().privateKey, key);
  } finally {
    await english.close();
  }
});
