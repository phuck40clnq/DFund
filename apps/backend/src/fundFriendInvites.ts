import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { MAX_MEMBERS } from "@dfund/shared";
import { db, transaction, type QueryClient } from "./db.js";
import {
  addressOf,
  bodyOf,
  ClientError,
  requireAddress,
  requireFundMember,
  uuidOf,
} from "./helpers.js";
import { fundParticipantsSql, normalizeThreshold } from "./membership.js";
import { usernameOf } from "./passwords.js";

async function ownedFund(request: FastifyRequest, address: string) {
  const owner = (await requireAddress(request)).toLowerCase();
  const fund = addressOf(address);
  const { rows } = await db.query<{ id: string }>(
    "SELECT id FROM drafts WHERE fund_address=$1 AND owner_address=$2",
    [fund.toLowerCase(), owner],
  );
  const draft = rows[0];
  if (!draft) throw new ClientError("Only the fund creator can invite friends.", 403);
  await requireFundMember(request, fund);
  return { draftId: draft.id, owner };
}

async function ownedDraft(client: QueryClient, rawId: string, owner: string, lock: boolean) {
  const id = uuidOf(rawId, "Draft not found");
  const { rows } = await client.query<{
    id: string;
    owner_address: string;
    fund_address: string | null;
    activation_token_hash: string | null;
  }>(
    `SELECT id, owner_address, fund_address, activation_token_hash FROM drafts WHERE id=$1${lock ? " FOR UPDATE" : ""}`,
    [id],
  );
  const draft = rows[0];
  if (!draft || draft.owner_address !== owner)
    throw new ClientError("Only the fund creator can invite friends.", 403);
  if (draft.fund_address) throw new ClientError("This fund is already active.", 400);
  if (lock && draft.activation_token_hash)
    throw new ClientError("Activation is in progress. Setup is locked.", 409);
  return draft;
}

function eligibleFriends(
  client: QueryClient,
  draftId: string,
  owner: string,
  role: "approver" | "member",
  username?: string,
) {
  return client.query<{ address: string; username: string; displayName: string; pending: boolean }>(
    `SELECT a.address, a.username, u.display_name AS "displayName", i.id IS NOT NULL AS pending
       FROM drafts d CROSS JOIN friendships f
       JOIN account_usernames a ON a.address=CASE WHEN f.sender=$2 THEN f.recipient ELSE f.sender END
       JOIN users u ON u.address=a.address
       LEFT JOIN fund_friend_invites i ON i.draft_id=$1 AND i.recipient=a.address AND i.role=$4 AND i.expires_at>now()
      WHERE d.id=$1 AND f.accepted_at IS NOT NULL AND (f.sender=$2 OR f.recipient=$2)
        AND ($3::text IS NULL OR a.username=$3)
        AND NOT EXISTS (SELECT 1 FROM (${fundParticipantsSql}) participant WHERE participant.address=a.address)
      ORDER BY a.username`,
    [draftId, owner, username ?? null, role],
  );
}

export function registerFundFriendInviteRoutes(app: FastifyInstance) {
  app.get<{ Params: { address: string } }>(
    "/funds/:address/friend-invites",
    async (request, reply) => {
      const { draftId, owner } = await ownedFund(request, request.params.address);
      const { rows } = await eligibleFriends(db, draftId, owner, "member");
      reply.header("Cache-Control", "no-store");
      return {
        friends: rows.map(({ username, displayName, pending }) => ({
          username,
          displayName,
          pending,
        })),
      };
    },
  );

  app.post<{ Params: { address: string } }>("/funds/:address/friend-invites", async (request) => {
    const { draftId, owner } = await ownedFund(request, request.params.address);
    const username = usernameOf(bodyOf(request).username);
    const { rows } = await eligibleFriends(db, draftId, owner, "member", username);
    const friend = rows[0];
    if (!friend) throw new ClientError("Choose a friend who is not already a fund member.", 400);
    const created = await db.query(
      `INSERT INTO fund_friend_invites(id,draft_id,inviter,recipient,role) VALUES($1,$2,$3,$4,'member')
       ON CONFLICT (draft_id,recipient) DO UPDATE SET id=EXCLUDED.id, role=EXCLUDED.role, expires_at=EXCLUDED.expires_at
       WHERE fund_friend_invites.expires_at<=now() RETURNING id`,
      [randomUUID(), draftId, owner, friend.address],
    );
    if (!created.rows.length)
      throw new ClientError("This friend already has a pending invite.", 409);
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>("/drafts/:id/friend-invites", async (request, reply) => {
    const owner = (await requireAddress(request)).toLowerCase();
    const draft = await ownedDraft(db, request.params.id, owner, false);
    const { rows } = await eligibleFriends(db, draft.id, owner, "approver");
    reply.header("Cache-Control", "no-store");
    return {
      friends: rows.map(({ username, displayName, pending }) => ({
        username,
        displayName,
        pending,
      })),
    };
  });

  app.post<{ Params: { id: string } }>("/drafts/:id/friend-invites", async (request) => {
    const owner = (await requireAddress(request)).toLowerCase();
    const username = usernameOf(bodyOf(request).username);
    return transaction(async (client) => {
      const draft = await ownedDraft(client, request.params.id, owner, true);
      const slots = await client.query<{ total: string }>(
        `SELECT (SELECT count(*) FROM draft_members WHERE draft_id=$1)
              + (SELECT count(*) FROM fund_friend_invites WHERE draft_id=$1 AND role='approver' AND expires_at>now()) AS total`,
        [draft.id],
      );
      if (Number(slots.rows[0]?.total ?? 0) >= MAX_MEMBERS)
        throw new ClientError(`Limit reached: ${MAX_MEMBERS} approvers`);
      const { rows } = await eligibleFriends(client, draft.id, owner, "approver", username);
      const friend = rows[0];
      if (!friend)
        throw new ClientError("Choose a friend who is not already a fund approver.", 400);
      const created = await client.query<{ id: string }>(
        `INSERT INTO fund_friend_invites(id,draft_id,inviter,recipient,role) VALUES($1,$2,$3,$4,'approver')
         ON CONFLICT (draft_id,recipient) DO UPDATE SET id=EXCLUDED.id, role=EXCLUDED.role, expires_at=EXCLUDED.expires_at
         WHERE fund_friend_invites.expires_at<=now() RETURNING id`,
        [randomUUID(), draft.id, owner, friend.address],
      );
      if (!created.rows[0]) throw new ClientError("This friend already has a pending invite.", 409);
      return { ok: true, id: created.rows[0].id };
    });
  });

  app.delete<{ Params: { id: string; inviteId: string } }>(
    "/drafts/:id/friend-invites/:inviteId",
    async (request) => {
      const owner = (await requireAddress(request)).toLowerCase();
      const inviteId = uuidOf(request.params.inviteId, "Invite not found");
      return transaction(async (client) => {
        const draft = await ownedDraft(client, request.params.id, owner, true);
        const removed = await client.query(
          "DELETE FROM fund_friend_invites WHERE id=$1 AND draft_id=$2 AND role='approver' RETURNING id",
          [inviteId, draft.id],
        );
        if (!removed.rows.length) throw new ClientError("Cannot cancel this invite", 404);
        return { ok: true };
      });
    },
  );

  app.get("/fund-friend-invites", async (request, reply) => {
    const user = (await requireAddress(request)).toLowerCase();
    const { rows } = await db.query(
      `SELECT i.id, d.name AS "fundName", u.display_name AS inviter, i.role
         FROM fund_friend_invites i JOIN drafts d ON d.id=i.draft_id JOIN users u ON u.address=i.inviter
        WHERE i.recipient=$1 AND i.expires_at>now()
          AND ((i.role='member' AND d.fund_address IS NOT NULL) OR (i.role='approver' AND d.fund_address IS NULL))
        ORDER BY i.expires_at DESC, i.id`,
      [user],
    );
    reply.header("Cache-Control", "no-store");
    return { invites: rows };
  });

  app.patch<{ Params: { id: string } }>("/fund-friend-invites/:id", async (request) => {
    const user = (await requireAddress(request)).toLowerCase();
    const unavailable = "Fund invitation unavailable or expired.";
    const id = uuidOf(request.params.id, unavailable);
    const { action } = bodyOf(request);
    if (action !== "accept" && action !== "decline")
      throw new ClientError("Choose a valid invitation action.");
    const lookup = await db.query<{ draft_id: string }>(
      "SELECT draft_id FROM fund_friend_invites WHERE id=$1 AND recipient=$2",
      [id, user],
    );
    const draftId = lookup.rows[0]?.draft_id;
    if (!draftId) throw new ClientError(unavailable, 404);
    return transaction(async (client) => {
      const draft = (
        await client.query<{
          id: string;
          fund_address: string | null;
          activation_token_hash: string | null;
        }>("SELECT id, fund_address, activation_token_hash FROM drafts WHERE id=$1 FOR UPDATE", [
          draftId,
        ])
      ).rows[0];
      const invite = (
        await client.query<{ id: string; role: string }>(
          "SELECT id, role FROM fund_friend_invites WHERE id=$1 AND recipient=$2 AND expires_at>now()",
          [id, user],
        )
      ).rows[0];
      if (!draft || !invite) throw new ClientError(unavailable, 404);
      if (invite.role === "member" && !draft.fund_address) throw new ClientError(unavailable, 404);
      if (invite.role === "approver" && draft.fund_address) throw new ClientError(unavailable, 404);
      if (invite.role === "approver" && draft.activation_token_hash)
        throw new ClientError("Activation is in progress. Setup is locked.", 409);
      const deleted = await client.query<{ id: string }>(
        "DELETE FROM fund_friend_invites WHERE id=$1 AND recipient=$2 AND expires_at>now() RETURNING id",
        [id, user],
      );
      if (!deleted.rows.length) throw new ClientError(unavailable, 404);
      if (action === "decline") return { fundAddress: null, role: invite.role };
      if (invite.role === "member") {
        await client.query(
          `INSERT INTO fund_community_members(draft_id,address)
           SELECT d.id,$2 FROM drafts d WHERE d.id=$1
             AND NOT EXISTS (SELECT 1 FROM (${fundParticipantsSql}) participant WHERE participant.address=$2)
           ON CONFLICT DO NOTHING`,
          [draft.id, user],
        );
        return { fundAddress: draft.fund_address, role: "member" as const };
      }
      const existing = await client.query(
        "SELECT 1 FROM draft_members WHERE draft_id=$1 AND address=$2",
        [draft.id, user],
      );
      if (!existing.rows.length) {
        const count = await client.query<{ count: string }>(
          "SELECT count(*) FROM draft_members WHERE draft_id=$1",
          [draft.id],
        );
        if (Number(count.rows[0]?.count ?? 0) >= MAX_MEMBERS)
          throw new ClientError(`Limit reached: ${MAX_MEMBERS} approvers`);
        const account = await client.query<{ display_name: string }>(
          "SELECT display_name FROM users WHERE address=$1",
          [user],
        );
        await client.query(
          "INSERT INTO draft_members(id, draft_id, address, display_name, accepted_at) VALUES($1,$2,$3,$4,now()) ON CONFLICT (draft_id, address) DO NOTHING",
          [randomUUID(), draft.id, user, account.rows[0]?.display_name ?? "Approver"],
        );
        await normalizeThreshold(client, draft.id);
      }
      return { fundAddress: null, role: "approver" as const };
    });
  });
}
