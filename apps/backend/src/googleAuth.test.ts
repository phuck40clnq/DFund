import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createSign, generateKeyPairSync } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { ClientError } from "./validation.js";
process.env.NODE_ENV = "development";
process.env.DEMO_LOCAL = "1";
process.env.DEMO_DATA_DIR = await mkdtemp(join(tmpdir(), "dfund-google-auth-"));
const clientId = "test-client.apps.googleusercontent.com";
const { db, initializeDatabase, closeDatabase } = await import("./db.js");
const { registerAuthRoutes } = await import("./auth.js");
const { setGoogleKeySource, verifyGoogleIdToken } = await import("./googleAuth.js");
const { authKeyFor, nextIp, registerInBrowser, registrationBody } =
  await import("./testAccounts.js");
await initializeDatabase();

// Google's key endpoint is replaced by a key pair made here; tokens are signed like Google signs them.
const google = generateKeyPairSync("rsa", { modulusLength: 2048 });
const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...google.publicKey.export({ format: "jwk" }), kid: "test-kid", alg: "RS256" };
setGoogleKeySource(async () => ({ keys: [jwk], maxAgeSeconds: 3600 }));
let subjects = 0;
function idToken(
  claims: Record<string, unknown> = {},
  { kid = "test-kid", key = google.privateKey, alg = "RS256" } = {},
) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = encode({
    iss: "https://accounts.google.com",
    aud: clientId,
    sub: `google-${++subjects}`,
    email: `Person${subjects}@Example.com`,
    email_verified: true,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...claims,
  });
  const head = encode({ alg, kid, typ: "JWT" });
  const signature = createSign("RSA-SHA256").update(`${head}.${body}`).sign(key, "base64url");
  return `${head}.${body}.${signature}`;
}

const logged: string[] = [];
async function server(googleClientId: string | undefined) {
  if (googleClientId) process.env.GOOGLE_CLIENT_ID = googleClientId;
  else delete process.env.GOOGLE_CLIENT_ID;
  const app = Fastify({
    logger: {
      level: "info",
      stream: new Writable({
        write(chunk, _encoding, done) {
          logged.push(String(chunk));
          done();
        },
      }),
    },
  });
  await app.register(cookie);
  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof ClientError)
      return reply.code(error.statusCode).send({ error: error.message });
    return reply.code(500).send({ error: String(error) });
  });
  registerAuthRoutes(app);
  return app;
}
const app = await server(clientId);
const disabled = await server(undefined);
process.env.GOOGLE_CLIENT_ID = clientId;
after(async () => {
  await app.close();
  await disabled.close();
  await closeDatabase();
});
const post = (url: string, payload: unknown, cookieHeader?: string, target = app) =>
  target.inject({
    method: "POST",
    url,
    remoteAddress: nextIp(),
    payload: payload as Record<string, unknown>,
    ...(cookieHeader ? { headers: { cookie: cookieHeader } } : {}),
  });
const password = "Wallet passphrase 42!";
const tokens: string[] = [];
const remember = (token: string) => (tokens.push(token), token);

test("ID tokens: only Google's signature, issuer, audience, lifetime and a verified email pass", async () => {
  const valid = await verifyGoogleIdToken(idToken({ sub: "abc", email: "A@B.com" }), clientId);
  assert.deepEqual(valid, { sub: "abc", email: "a@b.com" });
  assert.equal(
    (await verifyGoogleIdToken(idToken({ iss: "accounts.google.com" }), clientId)).sub.length > 0,
    true,
  );
  const refused = [
    idToken({}, { key: other.privateKey }),
    idToken({}, { kid: "unknown-kid" }),
    idToken({}, { alg: "HS256" }),
    idToken({ aud: "someone-else.apps.googleusercontent.com" }),
    idToken({ iss: "https://evil.example" }),
    idToken({ exp: Math.floor(Date.now() / 1000) - 1 }),
    idToken({ email_verified: false }),
    idToken({ sub: "" }),
    "not.a.token",
    "a.b",
  ];
  for (const token of refused)
    await assert.rejects(verifyGoogleIdToken(token, clientId), { statusCode: 401 }, token);
  await assert.rejects(verifyGoogleIdToken(42, clientId), { statusCode: 400 });
  // Swapping the payload of a valid token breaks the signature.
  const [head, , signature] = idToken().split(".");
  const forgedBody = Buffer.from(JSON.stringify({ sub: "victim", aud: clientId })).toString(
    "base64url",
  );
  await assert.rejects(verifyGoogleIdToken(`${head}.${forgedBody}.${signature}`, clientId), {
    statusCode: 401,
  });
});

test("without GOOGLE_CLIENT_ID every Google route is off and the button stays hidden", async () => {
  assert.deepEqual((await disabled.inject({ url: "/auth/config" })).json(), {
    googleClientId: null,
  });
  assert.equal(
    (await post("/auth/google", { idToken: idToken() }, undefined, disabled)).statusCode,
    404,
  );
  assert.equal(
    (await post("/auth/google/link", { idToken: idToken() }, undefined, disabled)).statusCode,
    404,
  );
  const { body } = await registrationBody(disabled, "no_google", password);
  assert.ok(body);
  const result = await post(
    "/auth/register",
    { ...body, googleIdToken: idToken() },
    undefined,
    disabled,
  );
  assert.equal(result.statusCode, 400);
  assert.deepEqual((await app.inject({ url: "/auth/config" })).json(), {
    googleClientId: clientId,
  });
});

test("an unlinked Google account cannot sign in; a bad token creates nothing", async () => {
  const unknown = await post("/auth/google", { idToken: idToken() });
  assert.equal(unknown.statusCode, 404);
  assert.equal(unknown.json().error, "This Google account has no DFund account.");
  assert.equal(unknown.cookies.length, 0);
  assert.equal((await post("/auth/google", { idToken: idToken({ aud: "x" }) })).statusCode, 401);
  assert.equal((await post("/auth/google", {})).statusCode, 400);

  const { body } = await registrationBody(app, "bad_google", password);
  assert.ok(body);
  const refused = await post("/auth/register", {
    ...body,
    googleIdToken: idToken({}, { key: other.privateKey }),
  });
  assert.equal(refused.statusCode, 401);
  assert.equal(
    (await db.query("SELECT 1 FROM password_accounts WHERE username='bad_google'")).rows.length,
    0,
  );
  // The registration challenge was not spent by the failed attempt.
  assert.equal((await post("/auth/register", body)).statusCode, 200);
});

test("sign-up with Google links the account; Google sign-in opens a session but never the box", async () => {
  const token = remember(idToken({ sub: "sub-alice", email: "alice@example.com" }));
  const { body } = await registrationBody(app, "g_alice", password);
  assert.ok(body);
  const created = await post("/auth/register", { ...body, googleIdToken: token });
  assert.equal(created.statusCode, 200, created.body);
  const user = created.json().user;
  assert.deepEqual(
    (await db.query("SELECT sub, address, email FROM google_identities WHERE sub='sub-alice'"))
      .rows,
    [{ sub: "sub-alice", address: user.address.toLowerCase(), email: "alice@example.com" }],
  );

  const signedIn = await post("/auth/google", { idToken: remember(idToken({ sub: "sub-alice" })) });
  assert.equal(signedIn.statusCode, 200, signedIn.body);
  assert.deepEqual(signedIn.json(), {
    user: {
      address: user.address,
      username: "g_alice",
      displayName: "g_alice",
      keySeenByServer: false,
    },
  });
  const session = signedIn.cookies[0];
  assert.ok(session);
  const cookieHeader = `${session.name}=${session.value}`;
  assert.equal(
    (await app.inject({ url: "/me", headers: { cookie: cookieHeader } })).json().user.username,
    "g_alice",
  );
  assert.equal(
    (
      await db.query(
        "SELECT auth_provider FROM sessions WHERE token_hash IS NOT NULL AND address=$1 ORDER BY expires_at DESC LIMIT 1",
        [user.address.toLowerCase()],
      )
    ).rows[0]?.auth_provider,
    "google",
  );
  // R-68: the box still needs the wallet password.
  assert.equal((await post("/auth/unlock", {}, cookieHeader)).statusCode, 400);
  const wrong = await authKeyFor(app, "g_alice", "Not the passphrase!");
  assert.equal(
    (await post("/auth/unlock", { authKey: wrong.authKey }, cookieHeader)).statusCode,
    401,
  );
  const right = await authKeyFor(app, "g_alice", password);
  const unlocked = await post("/auth/unlock", { authKey: right.authKey }, cookieHeader);
  assert.equal(unlocked.statusCode, 200);
  assert.ok(unlocked.json().wallet.cipher);

  // One Google account, one DFund account.
  const second = await registrationBody(app, "g_alice_two", password);
  assert.ok(second.body);
  const duplicate = await post("/auth/register", {
    ...second.body,
    googleIdToken: idToken({ sub: "sub-alice" }),
  });
  assert.equal(duplicate.statusCode, 409);
  assert.equal(duplicate.json().error, "This Google account already has a DFund account.");
  assert.equal(
    (await db.query("SELECT 1 FROM password_accounts WHERE username='g_alice_two'")).rows.length,
    0,
  );
});

test("a password account links Google only with its session and its password", async () => {
  const bob = await registerInBrowser(app, "g_bob", password);
  const { authKey } = await authKeyFor(app, "g_bob", password);
  const token = () => remember(idToken({ sub: "sub-bob", email: "bob@example.com" }));
  assert.equal((await post("/auth/google/link", { idToken: token(), authKey })).statusCode, 401);
  const wrong = await authKeyFor(app, "g_bob", "Wrong passphrase 1");
  assert.equal(
    (await post("/auth/google/link", { idToken: token(), authKey: wrong.authKey }, bob.cookie))
      .statusCode,
    401,
  );
  assert.equal(
    (await db.query("SELECT 1 FROM google_identities WHERE sub='sub-bob'")).rows.length,
    0,
  );
  const linked = await post("/auth/google/link", { idToken: token(), authKey }, bob.cookie);
  assert.equal(linked.statusCode, 200, linked.body);
  const signedIn = await post("/auth/google", { idToken: token() });
  assert.equal(signedIn.json().user.address, bob.address, "the wallet address does not change");
  // Already linked: to this account, or another Google account to it.
  assert.equal(
    (await post("/auth/google/link", { idToken: token(), authKey }, bob.cookie)).statusCode,
    409,
  );
  assert.equal(
    (
      await post(
        "/auth/google/link",
        { idToken: idToken({ sub: "sub-bob-2" }), authKey },
        bob.cookie,
      )
    ).statusCode,
    409,
  );
  const carol = await registerInBrowser(app, "g_carol", password);
  const carolKey = await authKeyFor(app, "g_carol", password);
  assert.equal(
    (await post("/auth/google/link", { idToken: token(), authKey: carolKey.authKey }, carol.cookie))
      .statusCode,
    409,
  );
});

test("no ID token ever reaches the log", () => {
  const all = logged.join("\n");
  assert.ok(logged.length > 0);
  for (const token of tokens)
    assert.ok(!all.includes(token.split(".")[2] ?? ""), "a token was logged");
});
