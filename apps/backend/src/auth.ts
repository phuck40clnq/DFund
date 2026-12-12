import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { getAddress } from "viem";
import { db, transaction, type QueryClient } from "./db.js";
import {
  ClientError,
  addressOf,
  bodyOf,
  cookieName,
  createRateLimiter,
  currentAddress,
  requireAddress,
  hash,
  hexOf,
  textOf,
} from "./helpers.js";
import {
  authKeyHash,
  fakeSalt,
  hexField,
  usernameOf,
  verifyAuthKey,
  type StoredAccount,
} from "./passwords.js";
import {
  consumeRegisterChallenge,
  consumeWalletRegisterChallenge,
  registerWalletAuth,
} from "./testWalletAuth.js";
import { publicClient } from "./chain.js";
import { googleClientId, verifyGoogleIdToken } from "./googleAuth.js";

// Accounts per docs/plan-1112/04-wallet-auth.md (A2): the browser creates, locks and opens the key. The
// server never receives a password or a key; it keeps the locked box, the salt and SHA-256(authKey).

const outdated = "The app has been updated. Reload the page.";
const wrongCredentials = "Incorrect username or password.";
const googleExpired = "Google sign-in expired. Please try again.";
// A Google nonce is a challenge row of its own purpose, keyed apart from wallet addresses.
const googleNonceKey = (nonce: string) => `google:${nonce}`;

type PublicUser = {
  address: string;
  username: string | null;
  displayName: string;
  keySeenByServer: boolean;
};
const userOf = (
  address: string,
  username: string | null,
  displayName: string,
  keySeen: boolean,
): PublicUser => ({
  address: getAddress(address),
  username,
  displayName,
  keySeenByServer: keySeen,
});
const boxOf = (row: StoredAccount) => ({
  cipher: row.wallet_cipher,
  iv: row.wallet_iv,
  tag: row.wallet_tag,
});

/** An old tab still posts `password`; refuse before looking at anything else (§2.4 step 5). */
function rejectOldClient(body: Record<string, unknown>) {
  if (Object.hasOwn(body, "password")) throw new ClientError(outdated);
}

const authKeyOf = (value: unknown) => Buffer.from(hexField(value, 64, "authKey"), "hex");

export function registerAuthRoutes(app: FastifyInstance) {
  const allow = createRateLimiter(20, 60_000);
  const allowSalt = createRateLimiter(20, 60_000);
  function limit(request: FastifyRequest) {
    if (!allow(request.ip)) throw new ClientError("Too many attempts. Try again in a minute.", 429);
  }
  async function session(
    request: FastifyRequest,
    reply: FastifyReply,
    address: string,
    provider: "password" | "wallet" | "google" | "test-wallet" = "password",
  ) {
    const token = randomBytes(32).toString("hex");
    await db.query("DELETE FROM sessions WHERE expires_at <= now() OR token_hash=$1", [
      hash(request.cookies[cookieName] ?? ""),
    ]);
    await db.query(
      "INSERT INTO sessions(token_hash,address,expires_at,auth_provider) VALUES($1,$2,now()+interval '7 days',$3)",
      [hash(token), address.toLowerCase(), provider],
    );
    const production = process.env.NODE_ENV === "production";
    reply.header("Cache-Control", "no-store");
    reply.setCookie(cookieName, token, {
      httpOnly: true,
      secure: production,
      // Same origin in every deploy (SERVE_WEB or the Pages proxy, ADR-014 #11), so Lax is enough.
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 86400,
    });
  }
  registerWalletAuth(app, session);
  // Google sign-in exists only when GOOGLE_CLIENT_ID is set (ADR-013 #5); it never touches the key box.
  const google = googleClientId();
  const allowGoogle = createRateLimiter(20, 60_000);
  async function googleIdentity(request: FastifyRequest, token: unknown) {
    if (!google) throw new ClientError("Google sign-in is not enabled.");
    if (!allowGoogle(request.ip))
      throw new ClientError("Too many attempts. Try again in a minute.", 429);
    const identity = await verifyGoogleIdToken(token, google);
    // ADR-013 #9: only a nonce this server issued and nobody has spent yet (no token replay).
    const open = await db.query(
      "SELECT 1 FROM challenges WHERE address=$1 AND purpose='google' AND expires_at > now()",
      [googleNonceKey(identity.nonce)],
    );
    if (!open.rows.length) throw new ClientError(googleExpired, 401);
    return identity;
  }
  /** Spends the token's nonce once; the loser of a race gets 401. */
  async function spendGoogleNonce(client: QueryClient, nonce: string) {
    const spent = await client.query(
      "DELETE FROM challenges WHERE address=$1 AND purpose='google' AND expires_at > now() RETURNING 1",
      [googleNonceKey(nonce)],
    );
    if (!spent.rows.length) throw new ClientError(googleExpired, 401);
  }
  async function googleTaken(sub: string) {
    const linked = await db.query("SELECT 1 FROM google_identities WHERE sub=$1", [sub]);
    if (linked.rows.length)
      throw new ClientError("This Google account already has a DFund account.", 409);
  }
  app.get("/auth/config", async () => ({ googleClientId: google }));
  if (google)
    app.post("/auth/google/nonce", async (request) => {
      if (!allowGoogle(request.ip))
        throw new ClientError("Too many attempts. Try again in a minute.", 429);
      const nonce = randomBytes(16).toString("hex");
      await db.query("DELETE FROM challenges WHERE expires_at <= now()");
      await db.query(
        `INSERT INTO challenges(address, nonce, expires_at, purpose)
         VALUES($1,$2,now() + interval '10 minutes','google')`,
        [googleNonceKey(nonce), nonce],
      );
      return { nonce };
    });

  app.post("/auth/salt", async (request) => {
    if (!allowSalt(request.ip))
      throw new ClientError("Too many attempts. Try again in a minute.", 429);
    const username = usernameOf(bodyOf(request).username);
    const result = await db.query<{ salt: string }>(
      "SELECT salt FROM password_accounts WHERE username=$1",
      [username],
    );
    return { salt: result.rows[0]?.salt ?? fakeSalt(username) };
  });

  app.post("/auth/register", async (request, reply) => {
    limit(request);
    const body = bodyOf(request);
    rejectOldClient(body);
    const username = usernameOf(body.username);
    const address = addressOf(body.address);
    const salt = hexField(body.salt, 64, "salt");
    const authKey = authKeyOf(body.authKey);
    const wallet = (body.wallet ?? {}) as Record<string, unknown>;
    const cipher = hexField(wallet.cipher, 132, "wallet");
    const iv = hexField(wallet.iv, 24, "wallet");
    const tag = hexField(wallet.tag, 32, "wallet");
    const signature = hexOf(body.signature, 65, "Signature");
    // Checked before the challenge is spent, so a bad Google token leaves the sign-up retryable.
    const identity =
      body.googleIdToken === undefined ? null : await googleIdentity(request, body.googleIdToken);
    if (identity) await googleTaken(identity.sub);
    // The signature proves the browser holds the key for `address` (R-63).
    await consumeRegisterChallenge(address, username, signature);
    try {
      await transaction(async (client) => {
        await client.query("INSERT INTO users(address,display_name) VALUES($1,$2)", [
          address.toLowerCase(),
          username,
        ]);
        await client.query(
          `INSERT INTO password_accounts(username,address,salt,password_hash,hash_version,key_seen_by_server,
             wallet_cipher,wallet_iv,wallet_tag) VALUES($1,$2,$3,$4,2,false,$5,$6,$7)`,
          [username, address.toLowerCase(), salt, authKeyHash(authKey), cipher, iv, tag],
        );
        if (identity) {
          await spendGoogleNonce(client, identity.nonce);
          await client.query("INSERT INTO google_identities(sub,address,email) VALUES($1,$2,$3)", [
            identity.sub,
            address.toLowerCase(),
            identity.email,
          ]);
        }
      });
    } catch (error) {
      if (typeof error === "object" && error && "code" in error && error.code === "23505")
        throw new ClientError("This username is already taken.", 409);
      throw error;
    }
    await session(request, reply, address);
    return { user: userOf(address, username, username, false) };
  });

  // A6 (O12): an account with no password; MetaMask keeps the key and signs everything.
  app.post("/auth/register-wallet", async (request, reply) => {
    limit(request);
    const body = bodyOf(request);
    rejectOldClient(body);
    const address = addressOf(body.address);
    const displayName = textOf(body.displayName, 2, 60, "Display name");
    const signature = hexOf(body.signature, 65, "Signature");
    await consumeWalletRegisterChallenge(address, signature);
    try {
      await db.query("INSERT INTO users(address,display_name) VALUES($1,$2)", [
        address.toLowerCase(),
        displayName,
      ]);
    } catch (error) {
      if (typeof error === "object" && error && "code" in error && error.code === "23505")
        throw new ClientError("This wallet already has a DFund account.", 409);
      throw error;
    }
    await session(request, reply, address, "wallet");
    return { user: userOf(address, null, displayName, false) };
  });

  app.post("/auth/login", async (request, reply) => {
    limit(request);
    const body = bodyOf(request);
    rejectOldClient(body);
    const username = usernameOf(body.username);
    const authKey = authKeyOf(body.authKey);
    const result = await db.query<StoredAccount & { display_name: string }>(
      "SELECT p.*, u.display_name FROM password_accounts p JOIN users u ON u.address=p.address WHERE p.username=$1",
      [username],
    );
    const row = result.rows[0];
    if (!verifyAuthKey(authKey, row) || !row) throw new ClientError(wrongCredentials, 401);
    await session(request, reply, row.address);
    return {
      user: userOf(row.address, row.username, row.display_name, row.key_seen_by_server),
      wallet: boxOf(row),
    };
  });

  // The box is returned only to someone who proves the password again, never for a cookie alone (R-68).
  app.post("/auth/unlock", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    limit(request);
    const address = await requireAddress(request);
    const body = bodyOf(request);
    rejectOldClient(body);
    const authKey = authKeyOf(body.authKey);
    const result = await db.query<StoredAccount>(
      "SELECT * FROM password_accounts WHERE address=$1",
      [address.toLowerCase()],
    );
    const row = result.rows[0];
    if (!row) throw new ClientError("Sign in with your password account again.", 401);
    if (!verifyAuthKey(authKey, row)) throw new ClientError(wrongCredentials, 401);
    return { wallet: boxOf(row) };
  });

  if (google) {
    // ADR-013: Google proves who signs in; the wallet password still unlocks the box (R-68).
    app.post("/auth/google", async (request, reply) => {
      const identity = await googleIdentity(request, bodyOf(request).idToken);
      const result = await db.query<{
        address: string;
        username: string | null;
        display_name: string;
        key_seen_by_server: boolean | null;
      }>(
        `SELECT g.address, p.username, u.display_name, p.key_seen_by_server
           FROM google_identities g JOIN users u ON u.address=g.address
           LEFT JOIN password_accounts p ON p.address=g.address WHERE g.sub=$1`,
        [identity.sub],
      );
      const row = result.rows[0];
      // A 404 keeps the nonce: the same token then starts the sign-up.
      if (!row) throw new ClientError("This Google account has no DFund account.", 404);
      await spendGoogleNonce(db, identity.nonce);
      await session(request, reply, row.address, "google");
      return {
        user: userOf(row.address, row.username, row.display_name, row.key_seen_by_server ?? false),
      };
    });

    // Linking needs the session and the password again, like unlocking the box.
    app.post("/auth/google/link", async (request) => {
      limit(request);
      const address = await requireAddress(request);
      const body = bodyOf(request);
      const identity = await googleIdentity(request, body.idToken);
      const authKey = authKeyOf(body.authKey);
      const result = await db.query<StoredAccount>(
        "SELECT * FROM password_accounts WHERE address=$1",
        [address.toLowerCase()],
      );
      if (!verifyAuthKey(authKey, result.rows[0])) throw new ClientError(wrongCredentials, 401);
      // The unique keys on sub and address decide, so two links racing cannot both win.
      try {
        await transaction(async (client) => {
          await spendGoogleNonce(client, identity.nonce);
          await client.query("INSERT INTO google_identities(sub,address,email) VALUES($1,$2,$3)", [
            identity.sub,
            address.toLowerCase(),
            identity.email,
          ]);
        });
      } catch (error) {
        if (typeof error === "object" && error && "code" in error && error.code === "23505")
          throw new ClientError(
            "This Google account or this DFund account is already linked.",
            409,
          );
        throw error;
      }
      return { ok: true, email: identity.email };
    });
  }

  app.post("/auth/logout", async (request, reply) => {
    if (request.cookies[cookieName])
      await db.query("DELETE FROM sessions WHERE token_hash=$1", [
        hash(request.cookies[cookieName]),
      ]);
    reply.clearCookie(cookieName, { path: "/" });
    return { ok: true };
  });

  app.get("/me", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const address = await currentAddress(request);
    if (!address) return { user: null };
    const result = await db.query<{
      display_name: string;
      username: string | null;
      key_seen_by_server: boolean | null;
    }>(
      "SELECT u.display_name,p.username,p.key_seen_by_server FROM users u LEFT JOIN password_accounts p ON p.address=u.address WHERE u.address=$1",
      [address.toLowerCase()],
    );
    const row = result.rows[0];
    return {
      user: userOf(
        address,
        row?.username ?? null,
        row?.display_name ?? "Member",
        row?.key_seen_by_server ?? false,
      ),
    };
  });

  if (process.env.DEMO_LOCAL === "1")
    app.post("/wallet/local-gas", async (request) => {
      const address = await requireAddress(request);
      const balance = await publicClient.getBalance({ address });
      if (balance < 10n ** 16n) {
        const rpc = publicClient.request as (input: {
          method: string;
          params: unknown[];
        }) => Promise<unknown>;
        await rpc({ method: "anvil_setBalance", params: [address, "0xde0b6b3a7640000"] });
      }
      return { ok: true };
    });
}
