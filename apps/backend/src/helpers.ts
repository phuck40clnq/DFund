import type { FastifyRequest } from "fastify";
import { getAddress, type Address } from "viem";
import { db } from "./db.js";
import { publicClient } from "./chain.js";
import { reconcileMembers } from "./membership.js";
import { fundAbi } from "@dfund/shared";
import { ClientError, addressOf, hash, type Body } from "./validation.js";

export * from "./validation.js";
export const bodyOf = (request: FastifyRequest) => (request.body ?? {}) as Body;
export const cookieName = "dfund_session";

export async function currentAddress(request: FastifyRequest): Promise<Address | null> {
  const session = request.cookies[cookieName];
  if (!session) return null;
  const result = await db.query<{ address: string }>(
    "SELECT address FROM sessions WHERE token_hash = $1 AND expires_at > now() AND (auth_provider IN ('password','wallet','google') OR $2)",
    [hash(session), process.env.NODE_ENV === "test" && process.env.DEMO_LOCAL === "1"],
  );
  return result.rows[0] ? getAddress(result.rows[0].address) : null;
}

export async function requireAddress(request: FastifyRequest): Promise<Address> {
  const address = await currentAddress(request);
  if (!address) throw new ClientError("Sign in to continue", 401);
  return address;
}

/** Resolves the fund only when the caller is one of its members. */
export async function requireFundMember(request: FastifyRequest, rawAddress: unknown) {
  const user = await requireAddress(request);
  const fund = addressOf(rawAddress);
  const communityAccess = await db.query(
    `SELECT 1 FROM drafts d WHERE d.fund_address=$1 AND (
       EXISTS (SELECT 1 FROM organization_members m WHERE m.organization_id=d.organization_id AND m.address=$2)
       OR EXISTS (SELECT 1 FROM fund_community_members c WHERE c.draft_id=d.id AND c.address=$2)
     )`,
    [fund.toLowerCase(), user.toLowerCase()],
  );
  if (communityAccess.rows.length) return { user, fund };
  const isListed = async () =>
    (
      await db.query(
        "SELECT 1 FROM drafts d JOIN draft_members m ON m.draft_id = d.id WHERE d.fund_address = $1 AND m.address = $2",
        [fund.toLowerCase(), user.toLowerCase()],
      )
    ).rows.length > 0;
  if (!(await isListed())) {
    // Someone added by a vote may not be indexed yet; the contract decides, not the server's copy.
    const known = await db.query("SELECT 1 FROM drafts WHERE fund_address = $1", [
      fund.toLowerCase(),
    ]);
    const onChain =
      known.rows.length > 0 &&
      (await publicClient
        .readContract({ address: fund, abi: fundAbi, functionName: "isMember", args: [user] })
        .catch(() => false));
    if (!onChain) throw new ClientError("You do not have access to this fund", 403);
    await reconcileMembers(fund);
  } else {
    // A member removed or who left on-chain must lose access at once, not at the next sync.
    const stillMember = await publicClient
      .readContract({ address: fund, abi: fundAbi, functionName: "isMember", args: [user] })
      .catch(() => false);
    if (!stillMember) {
      await reconcileMembers(fund).catch(() => undefined);
      throw new ClientError("You do not have access to this fund", 403);
    }
  }
  return { user, fund };
}
