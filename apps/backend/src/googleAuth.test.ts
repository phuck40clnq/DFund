import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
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
    nonce: "not-issued-by-dfund",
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
/** A token carrying a one-use nonce that the server issued, like the web passes it to Google. */
async function issued(claims: Record<string, unknown> = {}) {
  const response = await post("/auth/google/nonce", {});
  assert.equal(response.statusCode, 200, response.body);
  const { nonce } = response.json() as { nonce: string };
  assert.match(nonce, /^[0-9a-f]{32}$/);
  return remember(idToken({ ...claims, nonce }));
}

test("ID tokens: only Google's signature, issuer, audience, lifetime and a verified email pass", async () => {
  const valid = await verifyGoogleIdToken(
    idToken({ sub: "abc", email: "A@B.com", nonce: "n1" }),
    clientId,
  );
  assert.deepEqual(valid, { sub: "abc", email: "a@b.com", nonce: "n1" });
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
    idToken({ nonce: undefined }),
    idToken({ nonce: 7 }),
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

test("unknown key IDs refetch Google's keys at most once per 5 minutes", async () => {
  const rotated = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const rotatedJwk = {
    ...rotated.publicKey.export({ format: "jwk" }),
    kid: "rotated",
    alg: "RS256",
  };
  let fetches = 0;
  let published = [jwk];
  setGoogleKeySource(async () => (fetches++, { keys: published, maxAgeSeconds: 3600 }));
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  try {
    await verifyGoogleIdToken(idToken(), clientId);
    assert.equal(fetches, 1);
    published = [jwk, rotatedJwk];
    for (let i = 0; i < 5; i++)
      await assert.rejects(
        verifyGoogleIdToken(idToken({}, { kid: "rotated", key: rotated.privateKey }), clientId),
        { statusCode: 401 },
      );
    assert.equal(fetches, 1, "a flood of unknown kids does not hit Google");
    mock.timers.tick(5 * 60_000 + 1);
    const accepted = idToken({}, { kid: "rotated", key: rotated.privateKey });
    assert.ok((await verifyGoogleIdToken(accepted, clientId)).sub, "a rotated key is picked up");
    assert.equal(fetches, 2);
    await assert.rejects(verifyGoogleIdToken(idToken({}, { kid: "nope" }), clientId), {
      statusCode: 401,
    });
    assert.equal(fetches, 2);
  } finally {
    mock.timers.reset();
    setGoogleKeySource(async () => ({ keys: [jwk], maxAgeSeconds: 3600 }));
  }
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
  assert.equal((await post("/auth/google/nonce", {}, undefined, disabled)).statusCode, 404);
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
  const unknown = await post("/auth/google", { idToken: await issued() });
  assert.equal(unknown.statusCode, 404);
  assert.equal(unknown.json().error, "This Google account has no DFund account.");
  assert.equal(unknown.cookies.length, 0);
  assert.equal(
    (await post("/auth/google", { idToken: await issued({ aud: "x" }) })).statusCode,
    401,
  );
  assert.equal((await post("/auth/google", {})).statusCode, 400);
  // A valid Google token whose nonce DFund never issued (or already spent) is refused.
  const foreign = await post("/auth/google", { idToken: idToken() });
  assert.equal(foreign.statusCode, 401);
  assert.equal(foreign.json().error, "Google sign-in expired. Please try again.");

  const { body } = await registrationBody(app, "bad_google", password);
  assert.ok(body);
  const refused = await post("/auth/register", {
    ...body,
    googleIdToken: idToken({}, { key: other.privateKey }),
  });
  assert.equal(refused.statusCode, 401);
  const notIssued = await post("/auth/register", { ...body, googleIdToken: idToken() });
  assert.equal(notIssued.statusCode, 401);
  assert.equal(
    (await db.query("SELECT 1 FROM password_accounts WHERE username='bad_google'")).rows.length,
    0,
  );
  // The registration challenge was not spent by the failed attempt.
  assert.equal((await post("/auth/register", body)).statusCode, 200);
});

test("sign-up with Google links the account; Google sign-in opens a session but never the box", async () => {
  const token = await issued({ sub: "sub-alice", email: "alice@example.com" });
  // The first sign-in finds no account; that 404 leaves the token usable for the sign-up.
  assert.equal((await post("/auth/google", { idToken: token })).statusCode, 404);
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

  assert.equal(
    (await post("/auth/google", { idToken: token })).statusCode,
    401,
    "the sign-up spent its nonce",
  );
  const signInToken = await issued({ sub: "sub-alice" });
  const signedIn = await post("/auth/google", { idToken: signInToken });
  assert.equal(signedIn.statusCode, 200, signedIn.body);
  const replayed = await post("/auth/google", { idToken: signInToken });
  assert.equal(replayed.statusCode, 401, "a stolen ID token cannot be replayed");
  assert.equal(replayed.cookies.length, 0);
  assert.deepEqual(signedIn.json(), {
    user: {
      address: user.address,
      username: "g_alice",
      displayName: "g_alice",
      keySeenByServer: false,
      hasPassword: true,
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
    googleIdToken: await issued({ sub: "sub-alice" }),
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
  const token = () => issued({ sub: "sub-bob", email: "bob@example.com" });
  assert.equal(
    (await post("/auth/google/link", { idToken: await token(), authKey })).statusCode,
    401,
  );
  const wrong = await authKeyFor(app, "g_bob", "Wrong passphrase 1");
  assert.equal(
    (
      await post(
        "/auth/google/link",
        { idToken: await token(), authKey: wrong.authKey },
        bob.cookie,
      )
    ).statusCode,
    401,
  );
  assert.equal(
    (await db.query("SELECT 1 FROM google_identities WHERE sub='sub-bob'")).rows.length,
    0,
  );
  assert.equal(
    (await post("/auth/google/link", { idToken: idToken({ sub: "sub-bob" }), authKey }, bob.cookie))
      .statusCode,
    401,
    "a nonce DFund never issued",
  );
  const linkToken = await token();
  const linked = await post("/auth/google/link", { idToken: linkToken, authKey }, bob.cookie);
  assert.equal(linked.statusCode, 200, linked.body);
  assert.equal(
    (await post("/auth/google/link", { idToken: linkToken, authKey }, bob.cookie)).statusCode,
    401,
    "the link token works once",
  );
  const signedIn = await post("/auth/google", { idToken: await token() });
  assert.equal(signedIn.json().user.address, bob.address, "the wallet address does not change");
  // Already linked: to this account, or another Google account to it.
  assert.equal(
    (await post("/auth/google/link", { idToken: await token(), authKey }, bob.cookie)).statusCode,
    409,
  );
  assert.equal(
    (
      await post(
        "/auth/google/link",
        { idToken: await issued({ sub: "sub-bob-2" }), authKey },
        bob.cookie,
      )
    ).statusCode,
    409,
  );
  const carol = await registerInBrowser(app, "g_carol", password);
  const carolKey = await authKeyFor(app, "g_carol", password);
  assert.equal(
    (
      await post(
        "/auth/google/link",
        { idToken: await token(), authKey: carolKey.authKey },
        carol.cookie,
      )
    ).statusCode,
    409,
  );
});

test("two accounts linking one Google account at once: one wins, the other gets 409, never 500", async () => {
  const people = await Promise.all(
    [1, 2, 3, 4].map(async (n) => {
      const account = await registerInBrowser(app, `g_race_${n}`, password);
      const { authKey } = await authKeyFor(app, `g_race_${n}`, password);
      return { ...account, authKey, idToken: await issued({ sub: "sub-race" }) };
    }),
  );
  const results = await Promise.all(
    people.map((person) =>
      post(
        "/auth/google/link",
        { idToken: person.idToken, authKey: person.authKey },
        person.cookie,
      ),
    ),
  );
  assert.deepEqual(
    results.map((result) => result.statusCode).sort(),
    [200, 409, 409, 409],
    results.map((result) => result.body).join("\n"),
  );
  for (const result of results.filter((r) => r.statusCode === 409))
    assert.match(result.json().error, /already/);
});

test("no ID token ever reaches the log", () => {
  const all = logged.join("\n");
  assert.ok(logged.length > 0);
  for (const token of tokens)
    assert.ok(!all.includes(token.split(".")[2] ?? ""), "a token was logged");
});
