import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { parseSiweMessage } from "viem/siwe";
import { ClientError, hash } from "./validation.js";
process.env.NODE_ENV = "development";
process.env.DEMO_LOCAL = "1";
delete process.env.GOOGLE_CLIENT_ID;
process.env.DEMO_DATA_DIR = await mkdtemp(join(tmpdir(), "dfund-password-auth-"));
const { db, initializeDatabase, closeDatabase } = await import("./db.js");
const { registerAuthRoutes } = await import("./auth.js");
const { authKeyHash, fakeSalt } = await import("./passwords.js");
const { authKeyFor, nextIp, openBox, registerInBrowser, registrationBody } =
  await import("./testAccounts.js");
await initializeDatabase();

// Everything the app logs goes here, so the last test can check no secret was ever written.
const logged: string[] = [];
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
after(async () => {
  await app.close();
  await closeDatabase();
});
const post = (url: string, payload: unknown, cookieHeader?: string) =>
  app.inject({
    method: "POST",
    url,
    remoteAddress: nextIp(),
    payload: payload as Record<string, unknown>,
    ...(cookieHeader ? { headers: { cookie: cookieHeader } } : {}),
  });
const password = "My secret passphrase!";
const secrets: string[] = [password];
let first: Awaited<ReturnType<typeof registerInBrowser>>;

test("the stored hash is SHA-256 of the 32-byte authKey, not of its hex text (§2.2 vector)", () => {
  assert.equal(
    authKeyHash(Buffer.alloc(32)),
    "66687aadf862bd776c8fc18b8e9f8e20089714856ee233b3902a591d0d5f2925",
  );
  assert.notEqual(
    authKeyHash(Buffer.alloc(32)),
    "60e05bd1b195af2f94112fa7197a5c88289058840ce7c6df9693756bc6250f55",
  );
});

test("registration keeps only the box, the salt and SHA-256(authKey); the server never sees the key", async () => {
  const prepared = await registrationBody(app, "Long_123", password);
  assert.ok(prepared.body);
  const challenge = prepared.challenge.json();
  assert.match(challenge.message, /wants you to sign in with your Ethereum account/);
  assert.match(challenge.message, /Create DFund account long_123/);
  assert.match(challenge.expiresAt, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  secrets.push(prepared.body.authKey);
  const result = await post("/auth/register", prepared.body);
  assert.equal(result.statusCode, 200, result.body);
  assert.deepEqual(result.json(), {
    user: {
      address: prepared.account.address,
      username: "long_123",
      displayName: "long_123",
      keySeenByServer: false,
      hasPassword: true,
    },
  });
  assert.ok(!result.body.includes("privateKey"));
  const saved = (await db.query("SELECT * FROM password_accounts WHERE username='long_123'"))
    .rows[0] as Record<string, unknown> | undefined;
  assert.ok(saved);
  assert.equal(saved.hash_version, 2);
  assert.equal(saved.key_seen_by_server, false);
  assert.notEqual(saved.password_hash, prepared.body.authKey);
  assert.equal(saved.password_hash, authKeyHash(Buffer.from(prepared.body.authKey, "hex")));
  const cookieValue = result.cookies[0];
  assert.ok(cookieValue?.httpOnly);
  first = {
    username: "long_123",
    password,
    privateKey: "0x",
    address: prepared.account.address,
    cookie: `${cookieValue.name}=${cookieValue.value}`,
  };
});

test("sign-in returns the same box; the browser opens it to the same address", async () => {
  const { authKey, encKey } = await authKeyFor(app, "LONG_123", password);
  const result = await post("/auth/login", { username: "long_123", authKey });
  assert.equal(result.statusCode, 200, result.body);
  const key = openBox(result.json().wallet, result.json().user.address, encKey);
  secrets.push(key);
  assert.equal(privateKeyToAccount(key).address, first.address);
  assert.equal(result.json().user.address, first.address);
  assert.ok(!result.body.includes("privateKey"));
  assert.notEqual(`${result.cookies[0]?.name}=${result.cookies[0]?.value}`, first.cookie);
});

test("salts: real for known names in any case, stable fake ones for unknown names", async () => {
  const salt = async (username: unknown) =>
    (await post("/auth/salt", { username })).json().salt as string;
  const real = await salt("long_123");
  assert.equal(await salt("LONG_123"), real);
  assert.equal(await salt(" Long_123 "), real);
  const fake = await salt("Bob");
  assert.equal(fake, fakeSalt("bob"));
  assert.equal(await salt("bob"), fake);
  assert.equal(await salt(" bob "), fake);
  assert.match(fake, /^[0-9a-f]{64}$/);
  assert.equal((await post("/auth/salt", { username: "a b" })).statusCode, 400);
});

test("wrong passwords and unknown usernames get the same 401", async () => {
  const wrong = await authKeyFor(app, "long_123", "wrongpassword");
  const unknown = await authKeyFor(app, "not_registered", password);
  const a = await post("/auth/login", { username: "long_123", authKey: wrong.authKey });
  const b = await post("/auth/login", { username: "not_registered", authKey: unknown.authKey });
  assert.equal(a.statusCode, 401);
  assert.equal(b.statusCode, 401);
  assert.deepEqual(a.json(), { error: "Incorrect username or password." });
  assert.deepEqual(a.json(), b.json());
});

test("unlock needs the session and the password again; bad input is 400, a wrong key 401", async () => {
  const { authKey } = await authKeyFor(app, "long_123", password);
  assert.equal((await post("/auth/unlock", { authKey })).statusCode, 401);
  assert.equal((await post("/auth/unlock", {}, first.cookie)).statusCode, 400);
  assert.equal((await post("/auth/unlock", { authKey: "zz" }, first.cookie)).statusCode, 400);
  const wrong = await authKeyFor(app, "long_123", "wrongpassword");
  const denied = await post("/auth/unlock", { authKey: wrong.authKey }, first.cookie);
  assert.equal(denied.statusCode, 401);
  assert.ok(!denied.body.includes("cipher"));
  const unlocked = await post("/auth/unlock", { authKey }, first.cookie);
  assert.equal(unlocked.statusCode, 200, unlocked.body);
  assert.deepEqual(Object.keys(unlocked.json()), ["wallet"]);
  assert.equal(unlocked.cookies.length, 0);
  assert.equal(unlocked.headers["cache-control"], "no-store");
  const me = await app.inject({ url: "/me", headers: { cookie: first.cookie } });
  assert.deepEqual(me.json().user, {
    address: first.address,
    username: "long_123",
    displayName: "long_123",
    keySeenByServer: false,
    hasPassword: true,
  });
});

test("an old tab that still sends `password` is told to reload", async () => {
  for (const url of ["/auth/register", "/auth/login"]) {
    const response = await post(url, { username: "someone", password });
    assert.equal(response.statusCode, 400);
    assert.equal(response.json().error, "The app has been updated. Reload the page.");
  }
  const unlock = await post("/auth/unlock", { password }, first.cookie);
  assert.equal(unlock.json().error, "The app has been updated. Reload the page.");
});

test("registration challenges: expired, reused, renamed or signed by another key are refused", async () => {
  const fresh = await registrationBody(app, "carol_1", password);
  assert.ok(fresh.body);
  await db.query("UPDATE challenges SET expires_at = now() - interval '1 second'");
  assert.equal(
    (await post("/auth/register", fresh.body)).json().error,
    "Verification expired. Please try again.",
  );

  const renamed = await registrationBody(app, "carol_2", password);
  assert.ok(renamed.body);
  assert.equal(
    (await post("/auth/register", { ...renamed.body, username: "carol_3" })).statusCode,
    400,
  );
  assert.equal(
    (await post("/auth/register", renamed.body)).statusCode,
    200,
    "a refused attempt spends nothing",
  );
  assert.equal(
    (await post("/auth/register", renamed.body)).statusCode,
    400,
    "challenge is single-use",
  );

  const forged = await registrationBody(app, "carol_4", password);
  assert.ok(forged.body);
  const other = privateKeyToAccount(generatePrivateKey());
  const signature = await other.signMessage({ message: forged.challenge.json().message });
  const response = await post("/auth/register", { ...forged.body, signature });
  assert.equal(response.statusCode, 401);
  assert.equal(
    (await db.query("SELECT 1 FROM users WHERE address=$1", [forged.account.address.toLowerCase()]))
      .rows.length,
    0,
  );
  assert.equal(
    (
      await post("/auth/challenge", {
        purpose: "register",
        username: "LONG_123",
        address: other.address,
      })
    ).statusCode,
    409,
  );
  assert.equal(
    (await post("/auth/challenge", { purpose: "other", address: other.address })).statusCode,
    400,
  );
});

test("malformed registration fields are rejected", async () => {
  const good = await registrationBody(app, "dave_1", password);
  assert.ok(good.body);
  for (const change of [
    { salt: "abc" },
    { authKey: "A".repeat(64) },
    { wallet: { ...good.body.wallet, tag: "00" } },
    { signature: "0x1234" },
    { username: "a b" },
  ])
    assert.equal((await post("/auth/register", { ...good.body, ...change })).statusCode, 400);
});

test("database rules: old-format rows never sign in, and every insert must name its version", async () => {
  const account = privateKeyToAccount(generatePrivateKey());
  await db.query("INSERT INTO users(address,display_name) VALUES($1,'legacy_row')", [
    account.address.toLowerCase(),
  ]);
  await assert.rejects(
    db.query(
      "INSERT INTO password_accounts(username,address,salt,password_hash,wallet_cipher,wallet_iv,wallet_tag) VALUES('legacy_row',$1,'s','h','c','i','t')",
      [account.address.toLowerCase()],
    ),
  );
  const { authKey } = await authKeyFor(app, "legacy_row", password);
  await db.query(
    "INSERT INTO password_accounts(username,address,salt,password_hash,hash_version,wallet_cipher,wallet_iv,wallet_tag) VALUES('legacy_row',$1,$2,$3,1,'c','i','t')",
    [account.address.toLowerCase(), fakeSalt("legacy_row"), authKey],
  );
  // A raw (version 1) value equal to the authKey must not be accepted.
  assert.equal((await post("/auth/login", { username: "legacy_row", authKey })).statusCode, 401);
  const column = await db.query(
    "SELECT column_default FROM information_schema.columns WHERE table_name='password_accounts' AND column_name='hash_version'",
  );
  assert.equal(column.rows[0]?.column_default, null);
});

test("the migration hashes raw rows exactly once across restarts", async () => {
  const account = privateKeyToAccount(generatePrivateKey());
  await db.query("INSERT INTO users(address,display_name) VALUES($1,'migrated')", [
    account.address.toLowerCase(),
  ]);
  await db.query(
    "INSERT INTO password_accounts(username,address,salt,password_hash,hash_version,wallet_cipher,wallet_iv,wallet_tag) VALUES('migrated',$1,'s',$2,1,'c','i','t')",
    [account.address.toLowerCase(), "00".repeat(32)],
  );
  await initializeDatabase();
  const once = await db.query(
    "SELECT password_hash, hash_version FROM password_accounts WHERE username='migrated'",
  );
  assert.deepEqual(once.rows[0], {
    password_hash: "66687aadf862bd776c8fc18b8e9f8e20089714856ee233b3902a591d0d5f2925",
    hash_version: 2,
  });
  await initializeDatabase();
  const twice = await db.query(
    "SELECT password_hash FROM password_accounts WHERE username='migrated'",
  );
  assert.deepEqual(twice.rows, [{ password_hash: once.rows[0]?.password_hash }]);
});

test("unknown sessions and test-only routes cannot authenticate", async () => {
  await db.query(
    "INSERT INTO sessions(token_hash,address,expires_at,auth_provider) VALUES($1,$2,now()+interval '1 hour','legacy')",
    [hash("legacy"), first.address.toLowerCase()],
  );
  assert.equal(
    (await app.inject({ url: "/me", headers: { cookie: "dfund_session=legacy" } })).json().user,
    null,
  );
  assert.equal((await post("/auth/google", {})).statusCode, 404);
  assert.equal((await post("/auth/challenge", {})).statusCode, 404);
  // Wallet sign-in (A3) exists now; an empty body is simply invalid.
  assert.equal((await post("/auth/verify", {})).statusCode, 400);
});

test("wallet sign-in (A3): a viem account signs a login challenge and gets a session", async () => {
  const user = await registerInBrowser(app, "wallet_user", password);
  const challenge = await post("/auth/challenge", { purpose: "login", address: user.address });
  assert.equal(challenge.statusCode, 200);
  // EIP-4361: the message names this site, this chain, this wallet and what it is for.
  const parsed = parseSiweMessage(challenge.json().message);
  assert.equal(parsed.domain, "localhost:5173");
  assert.equal(parsed.uri, "http://localhost:5173");
  assert.equal(parsed.chainId, 31337);
  assert.equal(parsed.address, user.address);
  assert.equal(parsed.statement, "Sign in to DFund");
  assert.match(parsed.nonce ?? "", /^[0-9a-f]{32}$/);
  const signature = await privateKeyToAccount(user.privateKey).signMessage({
    message: challenge.json().message,
  });
  const signed = await post("/auth/verify", { address: user.address, signature });
  assert.equal(signed.statusCode, 200, signed.body);
  // Same `user` shape as /auth/login and /me (§10), so the web opens the session the same way.
  assert.deepEqual(signed.json().user, {
    address: user.address,
    username: "wallet_user",
    displayName: "wallet_user",
    keySeenByServer: false,
    hasPassword: true,
  });
  const session = signed.cookies[0];
  assert.ok(session);
  const me = await app.inject({
    url: "/me",
    headers: { cookie: `${session.name}=${session.value}` },
  });
  assert.equal(me.json().user.address, user.address);
  assert.equal(
    (await post("/auth/verify", { address: user.address, signature })).statusCode,
    400,
    "a signature works once",
  );

  const stranger = privateKeyToAccount(generatePrivateKey());
  const strangerChallenge = await post("/auth/challenge", {
    purpose: "login",
    address: stranger.address,
  });
  const strangerSignature = await stranger.signMessage({
    message: strangerChallenge.json().message,
  });
  assert.equal(
    (await post("/auth/verify", { address: stranger.address, signature: strangerSignature }))
      .statusCode,
    404,
  );

  const registering = await registrationBody(app, "not_login", password);
  assert.ok(registering.body);
  assert.equal(
    (
      await post("/auth/verify", {
        address: registering.account.address,
        signature: registering.body.signature,
      })
    ).statusCode,
    400,
    "a register challenge cannot be used to sign in",
  );

  await post("/auth/challenge", { purpose: "login", address: user.address });
  await db.query("UPDATE challenges SET expires_at = now() - interval '1 second'");
  assert.equal((await post("/auth/verify", { address: user.address, signature })).statusCode, 400);
});

test("wallet challenges: a bad signature never spends one, and a good one works exactly once", async () => {
  const user = await registerInBrowser(app, "siwe_owner", password);
  const owner = privateKeyToAccount(user.privateKey);
  const stranger = privateKeyToAccount(generatePrivateKey());
  const verify = (signature: string) => post("/auth/verify", { address: user.address, signature });
  const message = (
    await post("/auth/challenge", { purpose: "login", address: user.address })
  ).json().message as string;
  // A3: anyone may post a junk signature for this address; it is refused and spends nothing.
  assert.equal((await verify(await stranger.signMessage({ message }))).statusCode, 401);
  // The same words for another site or another chain are another message: refused too.
  const parsed = parseSiweMessage(message);
  for (const forged of [
    message.replace(`${parsed.domain} wants`, "evil.example wants"),
    message.replace(`Chain ID: ${parsed.chainId}`, "Chain ID: 1"),
  ]) {
    assert.notEqual(forged, message);
    assert.equal((await verify(await owner.signMessage({ message: forged }))).statusCode, 401);
  }
  // Racing the good signature: exactly one session.
  const good = await owner.signMessage({ message });
  const logins = await Promise.all([1, 2, 3].map(() => verify(good)));
  assert.deepEqual(logins.map((result) => result.statusCode).sort(), [200, 400, 400]);

  // A6: the same for a MetaMask-only sign-up.
  const wallet = privateKeyToAccount(generatePrivateKey());
  const signUp = (
    await post("/auth/challenge", {
      purpose: "wallet-register",
      address: wallet.address,
      username: "race_wallet",
    })
  ).json().message as string;
  const register = (signature: string) =>
    post("/auth/register-wallet", {
      address: wallet.address,
      username: "race_wallet",
      displayName: "Race",
      signature,
    });
  assert.equal((await register(await stranger.signMessage({ message: signUp }))).statusCode, 401);
  const signed = await wallet.signMessage({ message: signUp });
  const created = await Promise.all([1, 2, 3].map(() => register(signed)));
  assert.deepEqual(created.map((result) => result.statusCode).sort(), [200, 400, 400]);

  // A2: and for a password sign-up.
  const { body } = await registrationBody(app, "siwe_signup", password);
  assert.ok(body);
  const junk = await stranger.signMessage({ message: "anything" });
  assert.equal((await post("/auth/register", { ...body, signature: junk })).statusCode, 401);
  const accounts = await Promise.all([1, 2, 3].map(() => post("/auth/register", body)));
  assert.deepEqual(accounts.map((result) => result.statusCode).sort(), [200, 400, 400]);
});

test("challenges are kept per nonce: nobody can replace yours, and a wallet keeps at most 5", async () => {
  const user = await registerInBrowser(app, "nonce_owner", password);
  const owner = privateKeyToAccount(user.privateKey);
  const ask = async () => {
    const response = await post("/auth/challenge", { purpose: "login", address: user.address });
    assert.equal(response.statusCode, 200, response.body);
    return response.json().message as string;
  };
  const verify = async (message: string) =>
    (
      await post("/auth/verify", {
        address: user.address,
        signature: await owner.signMessage({ message }),
      })
    ).statusCode;

  // An attacker asks for new challenges for this wallet: the owner's challenge still works.
  const mine = await ask();
  for (let i = 0; i < 3; i++) await ask();
  const otherPurpose = await post("/auth/challenge", {
    purpose: "register",
    username: "nonce_squatter",
    address: user.address,
  });
  assert.equal(otherPurpose.statusCode, 200);
  assert.equal(await verify(mine), 200);
  // Used once, never twice: it no longer matches any open challenge.
  assert.equal(await verify(mine), 401);

  // A 6th live challenge for the same wallet and purpose drops the oldest.
  const issued: string[] = [];
  for (let i = 0; i < 6; i++) issued.push(await ask());
  const at = (i: number) => issued[i] ?? "";
  assert.equal(
    (
      await db.query(
        "SELECT count(*)::int AS n FROM challenges WHERE address=$1 AND purpose='login'",
        [user.address.toLowerCase()],
      )
    ).rows[0]?.n,
    5,
  );
  assert.equal(await verify(at(0)), 401, "the oldest was dropped");
  assert.equal(await verify(at(1)), 200);
  assert.equal(await verify(at(5)), 200);
  assert.equal(await verify(at(5)), 401);
  assert.equal(await verify(at(2)), 200, "the others stay usable");
});

test("MetaMask-only accounts (A6): refused without a fresh challenge signed by that wallet", async () => {
  const existing = await registerInBrowser(app, "has_password", password);
  const walletChallenge = (address: string, username = "mai_anh") =>
    post("/auth/challenge", { purpose: "wallet-register", address, username });
  assert.equal(
    (await walletChallenge(existing.address)).statusCode,
    409,
    "a wallet that already has an account cannot create another",
  );
  const wallet = privateKeyToAccount(generatePrivateKey());
  const body = (signature: string, displayName: unknown = "Mai Anh") => ({
    address: wallet.address,
    username: "mai_anh",
    displayName,
    signature,
  });
  const noChallenge = await wallet.signMessage({ message: "anything" });
  assert.equal((await post("/auth/register-wallet", body(noChallenge))).statusCode, 400);

  // A login or password-registration challenge cannot create a MetaMask-only account.
  const login = await post("/auth/challenge", { purpose: "login", address: wallet.address });
  const loginSignature = await wallet.signMessage({ message: login.json().message });
  assert.equal((await post("/auth/register-wallet", body(loginSignature))).statusCode, 400);

  const issued = await walletChallenge(wallet.address);
  assert.equal(issued.statusCode, 200, issued.body);
  assert.equal(
    parseSiweMessage(issued.json().message).statement,
    "Create DFund account mai_anh with this wallet",
  );
  // It cannot be spent as a sign-in either: it matches no open login challenge.
  const signature = await wallet.signMessage({ message: issued.json().message });
  assert.equal(
    (await post("/auth/verify", { address: wallet.address, signature })).statusCode,
    401,
  );

  const again = await walletChallenge(wallet.address);
  const stranger = privateKeyToAccount(generatePrivateKey());
  const forged = await stranger.signMessage({ message: again.json().message });
  assert.equal((await post("/auth/register-wallet", body(forged))).statusCode, 401);
  assert.equal(
    (await db.query("SELECT 1 FROM users WHERE address=$1", [wallet.address.toLowerCase()])).rows
      .length,
    0,
    "nothing is written for a bad signature",
  );

  await walletChallenge(wallet.address);
  assert.equal((await post("/auth/register-wallet", body(signature, "x"))).statusCode, 400);
  assert.equal(
    (await post("/auth/register-wallet", { ...body(signature), password: "x" })).statusCode,
    400,
  );
});

test("MetaMask sign-up (A6): the username follows the password rules and no account of either kind has it", async () => {
  const wallet = privateKeyToAccount(generatePrivateKey());
  const challenge = (username: unknown, address: string = wallet.address) =>
    post("/auth/challenge", { purpose: "wallet-register", address, username });
  const rule = { error: "Username must be 3–30 letters, numbers or underscores." };
  const taken = { error: "This username is already taken." };
  for (const username of [undefined, "", "ab", "a b", "x".repeat(31), "tên_tôi", 123]) {
    const refused = await challenge(username);
    assert.equal(refused.statusCode, 400, String(username));
    assert.deepEqual(refused.json(), rule);
  }
  // A password account's username, in any case and with spaces around it, is taken.
  const held = await challenge(" LONG_123 ");
  assert.equal(held.statusCode, 409);
  assert.deepEqual(held.json(), taken);

  // The signed message names the username, and the sign-up must send that same username.
  const issued = await challenge("Wallet_Name");
  assert.equal(issued.statusCode, 200, issued.body);
  assert.equal(
    parseSiweMessage(issued.json().message).statement,
    "Create DFund account wallet_name with this wallet",
  );
  const signature = await wallet.signMessage({ message: issued.json().message });
  const register = (username: unknown) =>
    post("/auth/register-wallet", {
      address: wallet.address,
      username,
      displayName: "Wallet Name",
      signature,
    });
  assert.equal((await register("other_name")).statusCode, 400, "signed for another username");
  const malformed = await register("a b");
  assert.equal(malformed.statusCode, 400);
  assert.deepEqual(malformed.json(), rule);
  // A password account takes the name between the challenge and the sign-up: 409, nothing written.
  await registerInBrowser(app, "wallet_name", password);
  const late = await register("WALLET_NAME");
  assert.equal(late.statusCode, 409);
  assert.deepEqual(late.json(), taken);
  assert.equal(
    (await db.query("SELECT 1 FROM users WHERE address=$1", [wallet.address.toLowerCase()])).rows
      .length,
    0,
  );

  // The other way round: a MetaMask account's username is taken for a password sign-up.
  const prepared = await registrationBody(app, "mm_first", password);
  assert.ok(prepared.body);
  const owner = privateKeyToAccount(generatePrivateKey());
  const ownerChallenge = await challenge("mm_first", owner.address);
  assert.equal(ownerChallenge.statusCode, 200, ownerChallenge.body);
  const created = await post("/auth/register-wallet", {
    address: owner.address,
    username: "mm_first",
    displayName: "First",
    signature: await owner.signMessage({ message: ownerChallenge.json().message }),
  });
  assert.equal(created.statusCode, 200, created.body);
  const raced = await post("/auth/register", prepared.body);
  assert.equal(raced.statusCode, 409, "the password sign-up lost the name after its challenge");
  assert.deepEqual(raced.json(), taken);
  assert.equal(
    (
      await db.query("SELECT 1 FROM users WHERE address=$1", [
        prepared.account.address.toLowerCase(),
      ])
    ).rows.length,
    0,
  );
  const refused = await registrationBody(app, "MM_First", password);
  assert.equal(refused.challenge.statusCode, 409);
  assert.deepEqual(refused.challenge.json(), taken);
  const another = privateKeyToAccount(generatePrivateKey());
  assert.equal((await challenge("mm_first", another.address)).statusCode, 409);
  // A MetaMask username never opens a password sign-in.
  const { authKey } = await authKeyFor(app, "mm_first", password);
  assert.equal((await post("/auth/login", { username: "mm_first", authKey })).statusCode, 401);
});

test("MetaMask-only accounts (A6): created with a username and a session, no password row, no key box", async () => {
  const wallet = privateKeyToAccount(generatePrivateKey());
  const issued = await post("/auth/challenge", {
    purpose: "wallet-register",
    address: wallet.address,
    username: "Mai_Anh_2",
  });
  const signature = await wallet.signMessage({ message: issued.json().message });
  const created = await post("/auth/register-wallet", {
    address: wallet.address.toLowerCase(),
    username: " Mai_Anh_2 ",
    displayName: "  Mai Anh  ",
    signature,
  });
  assert.equal(created.statusCode, 200, created.body);
  const expected = {
    address: wallet.address,
    username: "mai_anh_2",
    displayName: "Mai Anh",
    keySeenByServer: false,
    hasPassword: false,
  };
  assert.deepEqual(created.json().user, expected);
  const session = created.cookies[0];
  assert.ok(session);
  const cookie = `${session.name}=${session.value}`;
  assert.deepEqual((await app.inject({ url: "/me", headers: { cookie } })).json().user, expected);
  assert.equal(
    (
      await db.query("SELECT auth_provider FROM sessions WHERE address=$1", [
        wallet.address.toLowerCase(),
      ])
    ).rows[0]?.auth_provider,
    "wallet",
  );
  assert.equal(
    (
      await db.query("SELECT 1 FROM password_accounts WHERE address=$1", [
        wallet.address.toLowerCase(),
      ])
    ).rows.length,
    0,
  );
  assert.deepEqual(
    (
      await db.query("SELECT username, address FROM wallet_usernames WHERE address=$1", [
        wallet.address.toLowerCase(),
      ])
    ).rows,
    [{ username: "mai_anh_2", address: wallet.address.toLowerCase() }],
  );
  // No box to hand out, whatever is sent.
  assert.equal((await post("/auth/unlock", { authKey: "00".repeat(32) }, cookie)).statusCode, 401);
  // Used challenge: 400. Same wallet again: 409 at the challenge.
  assert.equal(
    (
      await post("/auth/register-wallet", {
        address: wallet.address,
        username: "mai_anh_2",
        displayName: "Again",
        signature,
      })
    ).statusCode,
    400,
  );
  assert.equal(
    (
      await post("/auth/challenge", {
        purpose: "wallet-register",
        address: wallet.address,
        username: "mai_anh_3",
      })
    ).statusCode,
    409,
  );
  // Later visits sign in with the wallet (A3).
  const login = await post("/auth/challenge", { purpose: "login", address: wallet.address });
  const loginSignature = await wallet.signMessage({ message: login.json().message });
  const signedIn = await post("/auth/verify", {
    address: wallet.address,
    signature: loginSignature,
  });
  assert.equal(signedIn.statusCode, 200, signedIn.body);
  assert.deepEqual(signedIn.json().user, expected);
});

test("a MetaMask account made before usernames chooses one once; password accounts cannot", async () => {
  // Such an account has a users row and a wallet session, nothing else.
  const legacy = async (name: string) => {
    const address = privateKeyToAccount(generatePrivateKey()).address;
    const token = `legacy-${name}`;
    await db.query("INSERT INTO users(address,display_name) VALUES($1,$2)", [
      address.toLowerCase(),
      name,
    ]);
    await db.query(
      "INSERT INTO sessions(token_hash,address,expires_at,auth_provider) VALUES($1,$2,now()+interval '1 hour','wallet')",
      [hash(token), address.toLowerCase()],
    );
    return { address, cookie: `dfund_session=${token}` };
  };
  const old = await legacy("Old Wallet");
  const choose = (username: unknown, cookieHeader?: string) =>
    post("/account/username", { username }, cookieHeader);
  const me = async (cookieHeader: string) =>
    (await app.inject({ url: "/me", headers: { cookie: cookieHeader } })).json().user;
  assert.deepEqual(await me(old.cookie), {
    address: old.address,
    username: null,
    displayName: "Old Wallet",
    keySeenByServer: false,
    hasPassword: false,
  });

  assert.equal((await choose("old_wallet")).statusCode, 401, "no session");
  assert.equal((await choose("old_wallet", "dfund_session=unknown")).statusCode, 401);
  for (const username of [undefined, "ab", "a b", "x".repeat(31)])
    assert.equal((await choose(username, old.cookie)).statusCode, 400, String(username));
  for (const username of ["LONG_123", "mm_first"]) {
    const held = await choose(username, old.cookie);
    assert.equal(held.statusCode, 409, username);
    assert.deepEqual(held.json(), { error: "This username is already taken." });
  }
  // A password account already has its username.
  const named = await registerInBrowser(app, "has_name", password);
  const renamed = await choose("new_name", named.cookie);
  assert.equal(renamed.statusCode, 409);
  assert.deepEqual(renamed.json(), { error: "This account already has a username." });
  assert.equal((await me(named.cookie)).username, "has_name");
  assert.equal(
    (await db.query("SELECT 1 FROM account_usernames WHERE username='new_name'")).rows.length,
    0,
  );
  assert.equal((await me(old.cookie)).username, null, "failed attempts change nothing");

  const chosen = await choose(" Old_Wallet ", old.cookie);
  assert.equal(chosen.statusCode, 200, chosen.body);
  const expected = {
    address: old.address,
    username: "old_wallet",
    displayName: "Old Wallet",
    keySeenByServer: false,
    hasPassword: false,
  };
  assert.deepEqual(chosen.json().user, expected);
  assert.deepEqual(await me(old.cookie), expected);
  // Once only, and the name is now taken for every kind of sign-up.
  const twice = await choose("newer_name", old.cookie);
  assert.equal(twice.statusCode, 409);
  assert.deepEqual(twice.json(), { error: "This account already has a username." });
  assert.equal((await registrationBody(app, "OLD_WALLET", password)).challenge.statusCode, 409);
  assert.equal(
    (
      await post("/auth/challenge", {
        purpose: "wallet-register",
        address: privateKeyToAccount(generatePrivateKey()).address,
        username: "old_wallet",
      })
    ).statusCode,
    409,
  );
  // Two accounts racing for one name: exactly one gets it.
  const [a, b] = [await legacy("Racer A"), await legacy("Racer B")];
  const race = await Promise.all([choose("race_name", a.cookie), choose("race_name", b.cookie)]);
  assert.deepEqual(race.map((response) => response.statusCode).sort(), [200, 409]);
  assert.equal(
    (await db.query("SELECT count(*)::int AS n FROM account_usernames WHERE username='race_name'"))
      .rows[0]?.n,
    1,
  );
});

test("logout revokes the session; another user gets a different wallet", async () => {
  await post("/auth/logout", {}, first.cookie);
  assert.equal(
    (await app.inject({ url: "/me", headers: { cookie: first.cookie } })).json().user,
    null,
  );
  const second = await registerInBrowser(app, "second_user", password);
  assert.notEqual(second.address, first.address);
});

test("local gas requires a session and only funds that account", async () => {
  const user = await registerInBrowser(app, "gas_user", password);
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
    assert.equal((await post("/wallet/local-gas", {})).statusCode, 401);
    const result = await post(
      "/wallet/local-gas",
      { address: "0x0000000000000000000000000000000000000002" },
      user.cookie,
    );
    assert.equal(result.statusCode, 200, result.body);
    assert.equal(String(params[0]).toLowerCase(), user.address.toLowerCase());
  } finally {
    publicClient.getBalance = originalBalance;
    publicClient.request = originalRequest;
  }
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
    const { authKey } = await authKeyFor(app, "long_123", password);
    const result = await shared.inject({
      method: "POST",
      url: "/auth/login",
      payload: { username: "long_123", authKey },
    });
    assert.equal(result.statusCode, 200, result.body);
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

test("authentication attempts are rate limited", async () => {
  let response;
  for (let i = 0; i < 22; i++)
    response = await app.inject({
      method: "POST",
      url: "/auth/login",
      remoteAddress: "10.9.9.9",
      payload: { username: "invalid" },
    });
  assert.equal(response?.statusCode, 429);
  // Challenge creation is limited per IP too.
  const wallet = privateKeyToAccount(generatePrivateKey()).address;
  const asked = [];
  for (let i = 0; i < 21; i++)
    asked.push(
      (
        await app.inject({
          method: "POST",
          url: "/auth/challenge",
          remoteAddress: "10.9.9.10",
          payload: { purpose: "login", address: wallet },
        })
      ).statusCode,
    );
  assert.deepEqual([asked[0], asked[19], asked[20]], [200, 200, 429]);
});

test("no password, authKey or key ever reaches the log", () => {
  const all = logged.join("\n");
  assert.ok(logged.length > 0);
  for (const secret of secrets) assert.ok(!all.includes(secret), "a secret was logged");
});
