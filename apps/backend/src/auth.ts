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
  currentAddress,
  hash,
  hexOf,
  textOf,
} from "./helpers.js";

const loginMessage = (address: string, nonce: string) =>
  `DFund đăng nhập\nVí: ${address}\nMã xác minh: ${nonce}\nMạng: ${process.env.DEMO_LOCAL === "1" ? "Demo cục bộ (31337)" : "Base Sepolia (84532)"}`;

// 20 login attempts per minute per client is far above normal use but stops table flooding.
// The local demo re-signs in on every role switch, so a presenter must not be locked out.
const allowLogin = createRateLimiter(process.env.DEMO_LOCAL === "1" ? 300 : 20, 60_000);

export function registerAuthRoutes(app: FastifyInstance) {
  app.post("/auth/challenge", async (request) => {
    if (!allowLogin(request.ip))
      throw new ClientError("Quá nhiều lần thử đăng nhập. Vui lòng chờ một phút.", 429);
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
    const body = bodyOf(request);
    const address = addressOf(body.address);
    const signature = hexOf(body.signature, 65, "Chữ ký");
    const displayName = textOf(body.displayName, 2, 60, "Tên hiển thị");
    const challenge = await db.query<{ nonce: string }>(
      "DELETE FROM challenges WHERE address = $1 AND expires_at > now() RETURNING nonce",
      [address.toLowerCase()],
    );
    if (!challenge.rows[0]) throw new ClientError("Hết hạn xác minh. Vui lòng thử lại.");
    if (
      !(await verifyMessage({
        address,
        message: loginMessage(address, challenge.rows[0].nonce),
        signature,
      }))
    ) {
      throw new ClientError("Chữ ký không hợp lệ", 401);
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
    const production = process.env.NODE_ENV === "production";
    const crossSite = production && process.env.SERVE_WEB !== "1";
    reply.setCookie(cookieName, session, {
      httpOnly: true,
      secure: production,
      sameSite: crossSite ? "none" : "lax",
      path: "/",
      maxAge: 7 * 86400,
    });
    return { address, displayName };
  });

  app.post("/auth/logout", async (request, reply) => {
    if (request.cookies[cookieName])
      await db.query("DELETE FROM sessions WHERE token_hash = $1", [
        hash(request.cookies[cookieName]),
      ]);
    reply.clearCookie(cookieName, { path: "/" });
    return { ok: true };
  });

  app.get("/me", async (request) => {
    const address = await currentAddress(request);
    if (!address) return { user: null };
    const result = await db.query<{ display_name: string }>(
      "SELECT display_name FROM users WHERE address = $1",
      [address.toLowerCase()],
    );
    return { user: { address, displayName: result.rows[0]?.display_name ?? "Thành viên" } };
  });
}
