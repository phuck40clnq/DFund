import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { db, transaction } from "./db.js";
import {
  ClientError,
  bodyOf,
  cookieName,
  createRateLimiter,
  currentAddress,
  requireAddress,
  hash,
} from "./helpers.js";
import { credentials, protectWallet, unlockWallet, type PasswordAccount } from "./passwords.js";
import { registerTestWalletAuth } from "./testWalletAuth.js";
import { publicClient } from "./chain.js";

export function registerAuthRoutes(app: FastifyInstance) {
  const allow = createRateLimiter(20, 60_000);
  // Only fixtures used by the explicit local-chain test process can bypass passwords.
  if (process.env.NODE_ENV === "test" && process.env.DEMO_LOCAL === "1")
    registerTestWalletAuth(app);
  function limit(request: FastifyRequest) {
    if (!allow(request.ip)) throw new ClientError("Too many attempts. Try again in a minute.", 429);
  }
  async function session(request: FastifyRequest, reply: FastifyReply, address: string) {
    const token = randomBytes(32).toString("hex");
    await db.query("DELETE FROM sessions WHERE expires_at <= now() OR token_hash=$1", [
      hash(request.cookies[cookieName] ?? ""),
    ]);
    await db.query(
      "INSERT INTO sessions(token_hash,address,expires_at,auth_provider) VALUES($1,$2,now()+interval '7 days','password')",
      [hash(token), address.toLowerCase()],
    );
    const production = process.env.NODE_ENV === "production";
    reply.header("Cache-Control", "no-store");
    reply.setCookie(cookieName, token, {
      httpOnly: true,
      secure: production,
      sameSite: production && process.env.SERVE_WEB !== "1" ? "none" : "lax",
      path: "/",
      maxAge: 7 * 86400,
    });
  }
  app.post("/auth/register", async (request, reply) => {
    limit(request);
    const { username, password } = credentials(bodyOf(request));
    if (!/^[\u0020-\u007e]+$/u.test(password))
      throw new ClientError("Use English letters, numbers, spaces or symbols for your password.");
    const privateKey = generatePrivateKey();
    const address = privateKeyToAccount(privateKey).address.toLowerCase();
    const protectedWallet = await protectWallet(password, privateKey, address);
    try {
      await transaction(async (client) => {
        await client.query("INSERT INTO users(address,display_name) VALUES($1,$2)", [
          address,
          username,
        ]);
        await client.query(
          "INSERT INTO password_accounts(username,address,salt,password_hash,wallet_cipher,wallet_iv,wallet_tag) VALUES($1,$2,$3,$4,$5,$6,$7)",
          [
            username,
            address,
            protectedWallet.salt,
            protectedWallet.password_hash,
            protectedWallet.wallet_cipher,
            protectedWallet.wallet_iv,
            protectedWallet.wallet_tag,
          ],
        );
      });
    } catch (error) {
      if (typeof error === "object" && error && "code" in error && error.code === "23505")
        throw new ClientError("This username is already taken.", 409);
      throw error;
    }
    await session(request, reply, address);
    return { user: { address, username, displayName: username }, privateKey };
  });
  app.post("/auth/login", async (request, reply) => {
    limit(request);
    const { username, password } = credentials(bodyOf(request));
    const result = await db.query<PasswordAccount>(
      "SELECT * FROM password_accounts WHERE username=$1",
      [username],
    );
    const privateKey = await unlockWallet(password, result.rows[0]);
    const row = result.rows[0];
    if (!row) throw new ClientError("Incorrect username or password.", 401);
    await session(request, reply, row.address);
    return { user: { address: row.address, username, displayName: username }, privateKey };
  });
  app.post("/auth/unlock", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    limit(request);
    const address = await requireAddress(request);
    const result = await db.query<PasswordAccount>(
      "SELECT * FROM password_accounts WHERE address=$1",
      [address.toLowerCase()],
    );
    const row = result.rows[0];
    if (!row) throw new ClientError("Sign in with your password account again.", 401);
    const { password } = credentials({
      username: row.username,
      password: bodyOf(request).password,
    });
    return { privateKey: await unlockWallet(password, row) };
  });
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
    const result = await db.query<{ display_name: string; username: string | null }>(
      "SELECT u.display_name,p.username FROM users u LEFT JOIN password_accounts p ON p.address=u.address WHERE u.address=$1",
      [address.toLowerCase()],
    );
    return {
      user: {
        address,
        displayName: result.rows[0]?.display_name ?? "Member",
        username: result.rows[0]?.username,
      },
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
