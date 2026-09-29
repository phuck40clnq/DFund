import type { FastifyRequest } from "fastify";
import { getAddress, type Address } from "viem";
import { db } from "./db.js";
import { ClientError, addressOf, hash, type Body } from "./validation.js";

export * from "./validation.js";
export const bodyOf = (request: FastifyRequest) => (request.body ?? {}) as Body;
export const cookieName = "dfund_session";

export async function currentAddress(request: FastifyRequest): Promise<Address | null> {
  const session = request.cookies[cookieName];
  if (!session) return null;
  const result = await db.query<{ address: string }>(
    "SELECT address FROM sessions WHERE token_hash = $1 AND expires_at > now()",
    [hash(session)],
  );
  return result.rows[0] ? getAddress(result.rows[0].address) : null;
}

export async function requireAddress(request: FastifyRequest): Promise<Address> {
  const address = await currentAddress(request);
  if (!address) throw new ClientError("Bạn cần đăng nhập và xác minh ví", 401);
  return address;
}

/** Resolves the fund only when the caller is one of its members. */
export async function requireFundMember(request: FastifyRequest, rawAddress: unknown) {
  const user = await requireAddress(request);
  const fund = addressOf(rawAddress);
  const membership = await db.query(
    "SELECT 1 FROM drafts d JOIN draft_members m ON m.draft_id = d.id WHERE d.fund_address = $1 AND m.address = $2",
    [fund.toLowerCase(), user.toLowerCase()],
  );
  if (!membership.rows.length) throw new ClientError("Bạn không thuộc quỹ này", 403);
  return { user, fund };
}
