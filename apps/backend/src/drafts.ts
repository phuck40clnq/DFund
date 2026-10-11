import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { getAddress } from "viem";
import {
  MAX_MEMBERS,
  NO_POLICY,
  clampThreshold,
  isValidThreshold,
  policyError,
  type FundPolicy,
} from "@dfund/shared";
import { verifyFundDeployment } from "./chain.js";
import { reconcileMembers } from "./membership.js";
import { db, transaction, type QueryClient } from "./db.js";
import {
  ClientError,
  addressOf,
  bodyOf,
  hexOf,
  numberOf,
  requireAddress,
  requireFundMember,
  textOf,
  uuidOf,
} from "./helpers.js";

const draftNotFound = "Không tìm thấy bản nháp";
const inviteNotFound = "Không tìm thấy lời mời";

/** Lifts a saved threshold back to a valid majority after members join or leave. */
async function normalizeThreshold(client: QueryClient, draftId: string) {
  const result = await client.query<{ threshold: number; confirmed: string }>(
    "SELECT d.threshold, (SELECT count(*) FROM draft_members m WHERE m.draft_id = d.id AND m.accepted_at IS NOT NULL) AS confirmed FROM drafts d WHERE d.id = $1",
    [draftId],
  );
  const row = result.rows[0];
  if (!row) return;
  const next = clampThreshold(row.threshold, Number(row.confirmed));
  if (next !== row.threshold)
    await client.query("UPDATE drafts SET threshold = $1 WHERE id = $2", [next, draftId]);
}

/** Reads a policy from a request body; an absent body means "no extra rules". */
function policyOf(value: unknown): FundPolicy {
  if (value === undefined || value === null) return NO_POLICY;
  if (typeof value !== "object") throw new ClientError("Chính sách duyệt chi không hợp lệ");
  const body = value as Record<string, unknown>;
  const policy: FundPolicy = {
    largeSpendBps: Number(body.largeSpendBps ?? 0),
    largeThreshold: Number(body.largeThreshold ?? 0),
    timelock: Number(body.timelock ?? 0),
    vetoThreshold: Number(body.vetoThreshold ?? 0),
  };
  const problem = policyError(policy);
  if (problem) throw new ClientError(problem);
  return policy;
}

export function registerDraftRoutes(app: FastifyInstance) {
  app.post("/drafts", async (request) => {
    const owner = await requireAddress(request);
    const body = bodyOf(request);
    const name = textOf(body.name, 2, 80, "Tên quỹ");
    if (Buffer.byteLength(name, "utf8") > 80)
      throw new ClientError("Tên quỹ phải dài tối đa 80 byte UTF-8");
    const description = textOf(body.description, 2, 500, "Mô tả");
    const duration = numberOf(body.votingDuration, 3600, 30 * 86400, "Thời hạn bỏ phiếu");
    const policy = policyOf(body.policy);
    const id = randomUUID();
    const user = await db.query<{ display_name: string }>(
      "SELECT display_name FROM users WHERE address = $1",
      [owner.toLowerCase()],
    );
    await transaction(async (client) => {
      await client.query(
        "INSERT INTO drafts(id, owner_address, name, description, threshold, voting_duration, large_spend_bps, large_threshold, timelock, veto_threshold) VALUES($1,$2,$3,$4,2,$5,$6,$7,$8,$9)",
        [
          id,
          owner.toLowerCase(),
          name,
          description,
          duration,
          policy.largeSpendBps,
          policy.largeThreshold,
          policy.timelock,
          policy.vetoThreshold,
        ],
      );
      await client.query(
        "INSERT INTO draft_members(id, draft_id, address, display_name, accepted_at) VALUES($1,$2,$3,$4,now())",
        [randomUUID(), id, owner.toLowerCase(), user.rows[0]?.display_name ?? "Người tạo"],
      );
    });
    return { id };
  });

  app.get("/drafts", async (request) => {
    const owner = await requireAddress(request);
    const result = await db.query(
      "SELECT * FROM drafts WHERE owner_address = $1 ORDER BY created_at DESC",
      [owner.toLowerCase()],
    );
    return { drafts: result.rows };
  });

  app.get<{ Params: { id: string } }>("/drafts/:id", async (request) => {
    const owner = await requireAddress(request);
    const id = uuidOf(request.params.id, draftNotFound);
    const result = await db.query("SELECT * FROM drafts WHERE id = $1 AND owner_address = $2", [
      id,
      owner.toLowerCase(),
    ]);
    if (!result.rows[0]) throw new ClientError(draftNotFound, 404);
    const members = await db.query(
      "SELECT address, display_name, invite_token, accepted_at FROM draft_members WHERE draft_id = $1 ORDER BY accepted_at NULLS LAST",
      [id],
    );
    return { draft: result.rows[0], members: members.rows };
  });

  app.post<{ Params: { id: string } }>("/drafts/:id/invites", async (request) => {
    const owner = await requireAddress(request);
    const id = uuidOf(request.params.id, draftNotFound);
    const draft = await db.query(
      "SELECT id, fund_address FROM drafts WHERE id = $1 AND owner_address = $2",
      [id, owner.toLowerCase()],
    );
    if (!draft.rows[0] || draft.rows[0].fund_address)
      throw new ClientError("Không thể tạo lời mời cho quỹ này");
    const count = await db.query<{ count: string }>(
      "SELECT count(*) FROM draft_members WHERE draft_id = $1",
      [id],
    );
    if (Number(count.rows[0]?.count ?? 0) >= MAX_MEMBERS)
      throw new ClientError(`Đã đạt giới hạn ${MAX_MEMBERS} thành viên`);
    const token = randomUUID();
    await db.query("INSERT INTO draft_members(id, draft_id, invite_token) VALUES($1,$2,$3)", [
      randomUUID(),
      id,
      token,
    ]);
    return { inviteToken: token };
  });

  app.get<{ Params: { token: string } }>("/invites/:token", async (request) => {
    const token = uuidOf(request.params.token, inviteNotFound);
    const result = await db.query(
      "SELECT d.name, d.description, d.fund_address, u.display_name AS inviter, m.accepted_at FROM draft_members m JOIN drafts d ON d.id = m.draft_id JOIN users u ON u.address = d.owner_address WHERE m.invite_token = $1",
      [token],
    );
    if (!result.rows[0]) throw new ClientError(inviteNotFound, 404);
    return { invite: result.rows[0] };
  });

  app.delete<{ Params: { id: string; token: string } }>(
    "/drafts/:id/invites/:token",
    async (request) => {
      const owner = await requireAddress(request);
      const id = uuidOf(request.params.id, draftNotFound);
      const token = uuidOf(request.params.token, inviteNotFound);
      const removed = await db.query(
        "DELETE FROM draft_members m USING drafts d WHERE m.draft_id = d.id AND d.id = $1 AND d.owner_address = $2 AND d.fund_address IS NULL AND m.invite_token = $3 AND m.accepted_at IS NULL RETURNING m.id",
        [id, owner.toLowerCase(), token],
      );
      if (!removed.rows.length) throw new ClientError("Không thể hủy lời mời này");
      return { ok: true };
    },
  );

  app.post<{ Params: { token: string } }>("/invites/:token/accept", async (request) => {
    const address = await requireAddress(request);
    const token = uuidOf(request.params.token, inviteNotFound);
    const member = await db.query<{
      id: string;
      draft_id: string;
      accepted_at: Date | null;
      fund_address: string | null;
    }>(
      "SELECT m.id, m.draft_id, m.accepted_at, d.fund_address FROM draft_members m JOIN drafts d ON d.id = m.draft_id WHERE m.invite_token = $1",
      [token],
    );
    const invite = member.rows[0];
    if (!invite || invite.accepted_at || invite.fund_address)
      throw new ClientError("Lời mời không còn hiệu lực");
    const existing = await db.query(
      "SELECT 1 FROM draft_members WHERE draft_id = $1 AND address = $2",
      [invite.draft_id, address.toLowerCase()],
    );
    if (existing.rows.length) throw new ClientError("Địa chỉ này đã tham gia quỹ");
    const user = await db.query<{ display_name: string }>(
      "SELECT display_name FROM users WHERE address = $1",
      [address.toLowerCase()],
    );
    await transaction(async (client) => {
      const updated = await client.query(
        "UPDATE draft_members SET address = $1, display_name = $2, accepted_at = now() WHERE id = $3 AND accepted_at IS NULL RETURNING id",
        [address.toLowerCase(), user.rows[0]?.display_name ?? "Thành viên", invite.id],
      );
      if (!updated.rows.length) throw new ClientError("Lời mời đã được nhận");
      await normalizeThreshold(client, invite.draft_id);
    });
    return { ok: true };
  });

  app.patch<{ Params: { id: string } }>("/drafts/:id/threshold", async (request) => {
    const owner = await requireAddress(request);
    const id = uuidOf(request.params.id, draftNotFound);
    const threshold = numberOf(bodyOf(request).threshold, 2, MAX_MEMBERS, "Ngưỡng phiếu");
    const members = await db.query<{ count: string }>(
      "SELECT count(*) FROM draft_members WHERE draft_id = $1 AND accepted_at IS NOT NULL",
      [id],
    );
    if (!isValidThreshold(threshold, Number(members.rows[0]?.count ?? 0)))
      throw new ClientError("Ngưỡng phiếu phải là đa số thành viên đã xác nhận");
    const result = await db.query(
      "UPDATE drafts SET threshold = $1 WHERE id = $2 AND owner_address = $3 AND fund_address IS NULL RETURNING id",
      [threshold, id, owner.toLowerCase()],
    );
    if (!result.rows[0]) throw new ClientError("Không thể sửa bản nháp này");
    return { ok: true };
  });

  app.patch<{ Params: { id: string } }>("/drafts/:id/policy", async (request) => {
    const owner = await requireAddress(request);
    const id = uuidOf(request.params.id, draftNotFound);
    const policy = policyOf(bodyOf(request));
    const result = await db.query(
      "UPDATE drafts SET large_spend_bps = $1, large_threshold = $2, timelock = $3, veto_threshold = $4 WHERE id = $5 AND owner_address = $6 AND fund_address IS NULL RETURNING id",
      [
        policy.largeSpendBps,
        policy.largeThreshold,
        policy.timelock,
        policy.vetoThreshold,
        id,
        owner.toLowerCase(),
      ],
    );
    if (!result.rows[0]) throw new ClientError("Không thể sửa bản nháp này");
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>("/drafts/:id/deployed", async (request) => {
    const owner = await requireAddress(request);
    const id = uuidOf(request.params.id, draftNotFound);
    const draft = await db.query<{
      name: string;
      threshold: number;
      voting_duration: number;
      large_spend_bps: number;
      large_threshold: number;
      timelock: number;
      veto_threshold: number;
      fund_address: string | null;
    }>(
      "SELECT name, threshold, voting_duration, large_spend_bps, large_threshold, timelock, veto_threshold, fund_address FROM drafts WHERE id = $1 AND owner_address = $2",
      [id, owner.toLowerCase()],
    );
    if (!draft.rows[0] || draft.rows[0].fund_address)
      throw new ClientError("Bản nháp không hợp lệ hoặc đã triển khai");
    const members = await db.query<{ address: string | null; accepted_at: Date | null }>(
      "SELECT address, accepted_at FROM draft_members WHERE draft_id = $1",
      [id],
    );
    if (
      members.rows.length < 2 ||
      members.rows.some((member) => !member.address || !member.accepted_at)
    ) {
      throw new ClientError("Chưa đủ thành viên xác nhận");
    }
    const body = bodyOf(request);
    const fundAddress = addressOf(body.fundAddress);
    const transactionHash = hexOf(body.transactionHash, 32, "Hash giao dịch");
    const valid = await verifyFundDeployment({
      fundAddress,
      transactionHash,
      owner,
      name: draft.rows[0].name,
      members: members.rows.map((member) => getAddress(member.address ?? "")),
      threshold: draft.rows[0].threshold,
      votingDuration: draft.rows[0].voting_duration,
      policy: {
        largeSpendBps: draft.rows[0].large_spend_bps,
        largeThreshold: draft.rows[0].large_threshold,
        timelock: draft.rows[0].timelock,
        vetoThreshold: draft.rows[0].veto_threshold,
      },
    });
    if (!valid) throw new ClientError("Giao dịch tạo quỹ không khớp bản nháp");
    await db.query(
      "UPDATE drafts SET fund_address = $1, transaction_hash = $2 WHERE id = $3 AND fund_address IS NULL",
      [fundAddress.toLowerCase(), transactionHash, id],
    );
    return { fundAddress };
  });

  app.get("/funds", async (request) => {
    const address = await requireAddress(request);
    const result = await db.query(
      "SELECT DISTINCT d.id, d.name, d.description, d.threshold, d.voting_duration, d.fund_address, d.transaction_hash, d.created_at FROM drafts d JOIN draft_members m ON m.draft_id = d.id WHERE m.address = $1 AND d.fund_address IS NOT NULL ORDER BY d.created_at DESC",
      [address.toLowerCase()],
    );
    return { funds: result.rows };
  });

  app.get<{ Params: { address: string } }>("/funds/:address/members", async (request) => {
    const { fund } = await requireFundMember(request, request.params.address);
    // The roster can change on-chain at any time (join, leave, replace), so follow it before answering.
    await reconcileMembers(fund).catch(() => undefined);
    const result = await db.query<{ address: string; display_name: string | null }>(
      "SELECT m.address, COALESCE(u.display_name, m.display_name) AS display_name FROM drafts d JOIN draft_members m ON m.draft_id = d.id LEFT JOIN users u ON u.address = m.address WHERE d.fund_address = $1 AND m.address IS NOT NULL",
      [fund.toLowerCase()],
    );
    return {
      members: result.rows.map((row) => ({
        address: getAddress(row.address),
        displayName: row.display_name ?? "Thành viên",
      })),
    };
  });
}
