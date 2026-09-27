import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { getAddress, type Hex } from "viem";
import { verifyFundDeployment } from "./chain.js";
import { db, transaction } from "./db.js";
import { addressOf, bodyOf, numberOf, requireAddress, textOf } from "./helpers.js";

export function registerDraftRoutes(app: FastifyInstance) {
  app.post("/drafts", async (request) => {
    const owner = await requireAddress(request);
    const body = bodyOf(request);
    const name = textOf(body.name, 2, 80, "Tên quỹ");
    if (Buffer.byteLength(name, "utf8") > 80)
      throw new Error("Tên quỹ phải dài tối đa 80 byte UTF-8");
    const description = textOf(body.description, 2, 500, "Mô tả");
    const duration = numberOf(body.votingDuration, 3600, 30 * 86400, "Thời hạn bỏ phiếu");
    const id = randomUUID();
    const user = await db.query<{ display_name: string }>(
      "SELECT display_name FROM users WHERE address = $1",
      [owner.toLowerCase()],
    );
    await transaction(async (client) => {
      await client.query(
        "INSERT INTO drafts(id, owner_address, name, description, threshold, voting_duration) VALUES($1,$2,$3,$4,2,$5)",
        [id, owner.toLowerCase(), name, description, duration],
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
    const result = await db.query("SELECT * FROM drafts WHERE id = $1 AND owner_address = $2", [
      request.params.id,
      owner.toLowerCase(),
    ]);
    if (!result.rows[0]) throw new Error("Không tìm thấy bản nháp");
    const members = await db.query(
      "SELECT address, display_name, invite_token, accepted_at FROM draft_members WHERE draft_id = $1 ORDER BY accepted_at NULLS LAST",
      [request.params.id],
    );
    return { draft: result.rows[0], members: members.rows };
  });

  app.post<{ Params: { id: string } }>("/drafts/:id/invites", async (request) => {
    const owner = await requireAddress(request);
    const draft = await db.query(
      "SELECT id, fund_address FROM drafts WHERE id = $1 AND owner_address = $2",
      [request.params.id, owner.toLowerCase()],
    );
    if (!draft.rows[0] || draft.rows[0].fund_address)
      throw new Error("Không thể tạo lời mời cho quỹ này");
    const count = await db.query<{ count: string }>(
      "SELECT count(*) FROM draft_members WHERE draft_id = $1",
      [request.params.id],
    );
    if (Number(count.rows[0]?.count ?? 0) >= 20) throw new Error("Đã đạt giới hạn 20 thành viên");
    const token = randomUUID();
    await db.query("INSERT INTO draft_members(id, draft_id, invite_token) VALUES($1,$2,$3)", [
      randomUUID(),
      request.params.id,
      token,
    ]);
    return { inviteToken: token };
  });

  app.get<{ Params: { token: string } }>("/invites/:token", async (request) => {
    const result = await db.query(
      "SELECT d.name, d.description, d.fund_address, u.display_name AS inviter, m.accepted_at FROM draft_members m JOIN drafts d ON d.id = m.draft_id JOIN users u ON u.address = d.owner_address WHERE m.invite_token = $1",
      [request.params.token],
    );
    if (!result.rows[0]) throw new Error("Không tìm thấy lời mời");
    return { invite: result.rows[0] };
  });

  app.delete<{ Params: { id: string; token: string } }>(
    "/drafts/:id/invites/:token",
    async (request) => {
      const owner = await requireAddress(request);
      const removed = await db.query(
        "DELETE FROM draft_members m USING drafts d WHERE m.draft_id = d.id AND d.id = $1 AND d.owner_address = $2 AND d.fund_address IS NULL AND m.invite_token = $3 AND m.accepted_at IS NULL RETURNING m.id",
        [request.params.id, owner.toLowerCase(), request.params.token],
      );
      if (!removed.rows.length) throw new Error("Không thể hủy lời mời này");
      return { ok: true };
    },
  );

  app.post<{ Params: { token: string } }>("/invites/:token/accept", async (request) => {
    const address = await requireAddress(request);
    const member = await db.query<{
      id: string;
      draft_id: string;
      accepted_at: Date | null;
      fund_address: string | null;
    }>(
      "SELECT m.id, m.draft_id, m.accepted_at, d.fund_address FROM draft_members m JOIN drafts d ON d.id = m.draft_id WHERE m.invite_token = $1",
      [request.params.token],
    );
    if (!member.rows[0] || member.rows[0].accepted_at || member.rows[0].fund_address)
      throw new Error("Lời mời không còn hiệu lực");
    const existing = await db.query(
      "SELECT 1 FROM draft_members WHERE draft_id = $1 AND address = $2",
      [member.rows[0].draft_id, address.toLowerCase()],
    );
    if (existing.rows.length) throw new Error("Địa chỉ này đã tham gia quỹ");
    const user = await db.query<{ display_name: string }>(
      "SELECT display_name FROM users WHERE address = $1",
      [address.toLowerCase()],
    );
    const updated = await db.query(
      "UPDATE draft_members SET address = $1, display_name = $2, accepted_at = now() WHERE id = $3 AND accepted_at IS NULL RETURNING id",
      [address.toLowerCase(), user.rows[0]?.display_name ?? "Thành viên", member.rows[0].id],
    );
    if (!updated.rows.length) throw new Error("Lời mời đã được nhận");
    return { ok: true };
  });

  app.patch<{ Params: { id: string } }>("/drafts/:id/threshold", async (request) => {
    const owner = await requireAddress(request);
    const threshold = numberOf(bodyOf(request).threshold, 2, 20, "Ngưỡng phiếu");
    const members = await db.query<{ count: string }>(
      "SELECT count(*) FROM draft_members WHERE draft_id = $1 AND accepted_at IS NOT NULL",
      [request.params.id],
    );
    const count = Number(members.rows[0]?.count ?? 0);
    if (threshold <= Math.floor(count / 2) || threshold > count)
      throw new Error("Ngưỡng phiếu phải là đa số thành viên đã xác nhận");
    const result = await db.query(
      "UPDATE drafts SET threshold = $1 WHERE id = $2 AND owner_address = $3 AND fund_address IS NULL RETURNING id",
      [threshold, request.params.id, owner.toLowerCase()],
    );
    if (!result.rows[0]) throw new Error("Không thể sửa bản nháp này");
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>("/drafts/:id/deployed", async (request) => {
    const owner = await requireAddress(request);
    const draft = await db.query<{
      name: string;
      threshold: number;
      voting_duration: number;
      fund_address: string | null;
    }>(
      "SELECT name, threshold, voting_duration, fund_address FROM drafts WHERE id = $1 AND owner_address = $2",
      [request.params.id, owner.toLowerCase()],
    );
    if (!draft.rows[0] || draft.rows[0].fund_address)
      throw new Error("Bản nháp không hợp lệ hoặc đã triển khai");
    const members = await db.query<{ address: string | null; accepted_at: Date | null }>(
      "SELECT address, accepted_at FROM draft_members WHERE draft_id = $1",
      [request.params.id],
    );
    if (
      members.rows.length < 2 ||
      members.rows.some((member) => !member.address || !member.accepted_at)
    ) {
      throw new Error("Chưa đủ thành viên xác nhận");
    }
    const body = bodyOf(request);
    const fundAddress = addressOf(body.fundAddress);
    const transactionHash = textOf(body.transactionHash, 66, 66, "Hash giao dịch") as Hex;
    const valid = await verifyFundDeployment({
      fundAddress,
      transactionHash,
      owner,
      name: draft.rows[0].name,
      members: members.rows.map((member) => getAddress(member.address ?? "")),
      threshold: draft.rows[0].threshold,
      votingDuration: draft.rows[0].voting_duration,
    });
    if (!valid) throw new Error("Giao dịch tạo quỹ không khớp bản nháp");
    await db.query(
      "UPDATE drafts SET fund_address = $1, transaction_hash = $2 WHERE id = $3 AND fund_address IS NULL",
      [fundAddress.toLowerCase(), transactionHash, request.params.id],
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
}
