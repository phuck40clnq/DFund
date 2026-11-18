// Wallet fixtures for the local-chain smoke suite only; not registered in normal operation.
import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { verifyMessage } from "viem";
import { db } from "./db.js";
import {
  ClientError,
  addressOf,
  bodyOf,
  cookieName,
  createRateLimiter,
  hash,
  hexOf,
  textOf,
} from "./helpers.js";
const allowLogin = createRateLimiter(100, 60_000);
const loginMessage = (address: string, nonce: string) =>
  `DFund sign-in\nWallet: ${address}\nVerification code: ${nonce}\nNetwork: Local demo (31337)`;
export function registerTestWalletAuth(app: FastifyInstance) {
  app.post("/auth/challenge", async (request) => {
    if (process.env.NODE_ENV !== "test" || process.env.DEMO_LOCAL !== "1")
      throw new ClientError("Not found", 404);
    if (!allowLogin(request.ip))
      throw new ClientError("Too many sign-in attempts. Try again in a minute.", 429);
    const address = addressOf(bodyOf(request).address);
    const nonce = randomBytes(16).toString("hex");
    await db.query("DELETE FROM challenges WHERE expires_at <= now()");
    await db.query(
      "INSERT INTO challenges(address, nonce, expires_at) VALUES($1,$2,now() + interval '5 minutes') ON CONFLICT(address) DO UPDATE SET nonce = $2, expires_at = now() + interval '5 minutes'",
      [address.toLowerCase(), nonce],
    );
    return { message: loginMessage(address, nonce) };
  });

  app.post("/auth/verify", async (request, reply) => {
    if (process.env.NODE_ENV !== "test" || process.env.DEMO_LOCAL !== "1")
      throw new ClientError("Not found", 404);
    const body = bodyOf(request);
    const address = addressOf(body.address);
    const signature = hexOf(body.signature, 65, "Signature");
    const displayName = textOf(body.displayName, 2, 60, "Display name");
    const challenge = await db.query<{ nonce: string }>(
      "DELETE FROM challenges WHERE address = $1 AND expires_at > now() RETURNING nonce",
      [address.toLowerCase()],
    );
    if (!challenge.rows[0]) throw new ClientError("Verification expired. Please try again.");
    if (
      !(await verifyMessage({
        address,
        message: loginMessage(address, challenge.rows[0].nonce),
        signature,
      }))
    ) {
      throw new ClientError("Invalid signature", 401);
    }
    await db.query(
      "INSERT INTO users(address, display_name) VALUES($1,$2) ON CONFLICT(address) DO UPDATE SET display_name = $2",
      [address.toLowerCase(), displayName],
    );
    // Keep invite rows in sync so member lists show the latest name.
    await db.query("UPDATE draft_members SET display_name = $2 WHERE address = $1", [
      address.toLowerCase(),
      displayName,
    ]);
    await db.query("DELETE FROM sessions WHERE expires_at <= now()");
    const session = randomBytes(32).toString("hex");
    await db.query(
      "INSERT INTO sessions(token_hash, address, expires_at) VALUES($1,$2,now() + interval '7 days')",
      [hash(session), address.toLowerCase()],
    );
    reply.setCookie(cookieName, session, {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 86400,
    });
    return { address, displayName };
  });
}
