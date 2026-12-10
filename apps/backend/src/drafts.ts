import { randomUUID, randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { getAddress } from "viem";
import {
  MAX_MEMBERS,
  NO_POLICY,
  SHARED_SIMPLE_POLICY,
  fundThemes,
  isFundTemplate,
  isFundTheme,
  isValidThreshold,
  policyError,
  sharedPolicyError,
  type FundPolicy,
  type FundTemplate,
  type FundTheme,
} from "@dfund/shared";
import { fallbackMode, verifyFundDeployment } from "./chain.js";
import {
  reconcileMembers,
  fundMemberCountSql,
  fundParticipantsSql,
  normalizeThreshold,
} from "./membership.js";
import { db, transaction, type QueryClient } from "./db.js";
import {
  ClientError,
  addressOf,
  bodyOf,
  hexOf,
  hash,
  numberOf,
  requireAddress,
  requireFundMember,
  textOf,
  uuidOf,
} from "./helpers.js";

const draftNotFound = "Draft not found";
const inviteNotFound = "Invite not found";

async function pendingApproverFriendInviteCount(client: QueryClient, draftId: string) {
  const result = await client.query<{ count: string }>(
    "SELECT count(*) FROM fund_friend_invites WHERE draft_id=$1 AND role='approver' AND expires_at>now()",
    [draftId],
  );
  return Number(result.rows[0]?.count ?? 0);
}

/** New funds are SharedFunds, which always wait; fallback mode creates old funds (05-app.md §2.7). */
const checkPolicy = (policy: FundPolicy) =>
  fallbackMode() ? policyError(policy) : sharedPolicyError(policy);

/** Reads a policy from a request body; an absent body means the simplest rules for the current mode. */
function policyOf(value: unknown): FundPolicy {
  const defaults = fallbackMode() ? NO_POLICY : SHARED_SIMPLE_POLICY;
  if (value === undefined || value === null) return defaults;
  if (typeof value !== "object") throw new ClientError("Invalid approval policy");
  const body = value as Record<string, unknown>;
  const policy: FundPolicy = {
    largeSpendBps: Number(body.largeSpendBps ?? defaults.largeSpendBps),
    largeThreshold: Number(body.largeThreshold ?? defaults.largeThreshold),
    timelock: Number(body.timelock ?? defaults.timelock),
    vetoThreshold: Number(body.vetoThreshold ?? defaults.vetoThreshold),
  };
  const problem = checkPolicy(policy);
  if (problem) throw new ClientError(problem);
  return policy;
}

const policyPresets = ["simple", "balanced", "strict", "demo"] as const;

/** The suggested level the rules came from (05-app SC-02); absent means the rules were set by hand. */
function presetOf(value: unknown): (typeof policyPresets)[number] | null {
  if (value === undefined || value === null) return null;
  const preset = policyPresets.find((id) => id === value);
  if (!preset) throw new ClientError("Unknown suggested rules");
  return preset;
}

/** Template and theme of a new draft (05-app.md §3.1, §7). Absent values keep the old defaults. */
function setupOf(body: Record<string, unknown>): { template: FundTemplate; theme: FundTheme } {
  const theme = body.theme ?? "community";
  if (!isFundTheme(theme)) throw new ClientError("Unknown fund theme");
  const template =
    body.template ?? fundThemes.find((candidate) => candidate.code === theme)?.template ?? "club";
  if (!isFundTemplate(template)) throw new ClientError("Unknown fund template");
  if (fallbackMode() && template !== "club")
    throw new ClientError("Only club funds can be created in fallback mode");
  return { template, theme };
}

type GoalRow = {
  goal_amount?: string | null;
  goal_deadline?: Date | string | null;
  goal_updated_by?: string | null;
  goal_updated_at?: Date | string | null;
};
const iso = (value: Date | string) => new Date(value).toISOString();
export function goalOf(row: GoalRow) {
  if (!row.goal_amount || !row.goal_deadline) return null;
  return {
    amount: String(row.goal_amount),
    deadline: iso(row.goal_deadline),
    updatedBy: row.goal_updated_by ? getAddress(row.goal_updated_by) : null,
    updatedAt: row.goal_updated_at ? iso(row.goal_updated_at) : null,
  };
}

const addressFields = ["fund_address", "owner_address", "factory_address"] as const;

/** Adds the API's derived fields to a `drafts` row; addresses leave the API in EIP-55 form. */
export function fundFields<T extends object>(row: T) {
  const fields = row as GoalRow & { fund_kind?: string | null };
  const addresses: Record<string, string> = {};
  for (const key of addressFields) {
    const value = (row as Record<string, unknown>)[key];
    if (typeof value === "string") addresses[key] = getAddress(value);
  }
  return { ...row, ...addresses, kind: fields.fund_kind ?? null, goal: goalOf(fields) };
}

type ActivationDraft = {
  threshold: number;
  large_spend_bps: number;
  large_threshold: number;
  timelock: number;
  veto_threshold: number;
  fund_address: string | null;
  activation_token_hash?: string | null;
};
function activation(
  draft: ActivationDraft,
  members: { address: string | null; accepted_at: unknown }[],
  pendingFriendInvites = 0,
) {
  let reason: string | null;
  if (draft.fund_address) reason = "This fund is already active.";
  else if (draft.activation_token_hash) reason = "Activation is in progress.";
  else if (members.filter((member) => member.address && member.accepted_at).length < 2)
    reason = "Add at least one more approver to activate this fund.";
  else if (
    members.some((member) => !member.address || !member.accepted_at) ||
    pendingFriendInvites > 0
  )
    reason = "Accept or cancel pending invitations before activation.";
  else if (members.length > MAX_MEMBERS || !isValidThreshold(draft.threshold, members.length))
    reason = "Choose a valid approval threshold before activation.";
  else
    reason = checkPolicy({
      largeSpendBps: draft.large_spend_bps,
      largeThreshold: draft.large_threshold,
      timelock: draft.timelock,
      vetoThreshold: draft.veto_threshold,
    });
  return { ready: reason === null, reason, inProgress: Boolean(draft.activation_token_hash) };
}

type LockedDraft = ActivationDraft & {
  id: string;
  owner_address: string;
  name: string;
  voting_duration: number;
};
async function lockDraft(client: QueryClient, id: string, owner?: string, allowFrozen = false) {
  const result = await client.query<LockedDraft>("SELECT * FROM drafts WHERE id=$1 FOR UPDATE", [
    id,
  ]);
  const draft = result.rows[0];
  if (!draft || (owner && draft.owner_address !== owner.toLowerCase()))
    throw new ClientError("Cannot edit this draft");
  if (draft.fund_address) throw new ClientError("This fund is already active.");
  if (draft.activation_token_hash && !allowFrozen)
    throw new ClientError("Activation is in progress. Setup is locked.", 409);
  return draft;
}
function tokenOf(value: unknown) {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/.test(value))
    throw new ClientError("Invalid activation token", 409);
  return value;
}
const publicDraft = <T extends { activation_token_hash?: string | null }>(draft: T) => ({
  ...draft,
  activation_token_hash: undefined,
});

export function registerDraftRoutes(app: FastifyInstance, verifyDeployment = verifyFundDeployment) {
  app.post("/drafts", async (request) => {
    const owner = await requireAddress(request);
    const body = bodyOf(request);
    const name = textOf(body.name, 2, 80, "Fund name");
    if (Buffer.byteLength(name, "utf8") > 80)
      throw new ClientError("The fund name must not exceed 80 UTF-8 bytes");
    const description = textOf(body.description, 2, 500, "Description");
    const duration = numberOf(body.votingDuration, 3600, 30 * 86400, "Voting period");
    const policy = policyOf(body.policy);
    const policyPreset = presetOf(body.policyPreset);
    const { template, theme } = setupOf(body);
    const organizationId = body.organizationId
      ? uuidOf(body.organizationId, "Organization not found")
      : null;
    if (organizationId) {
      const role = await db.query(
        "SELECT 1 FROM organization_members WHERE organization_id=$1 AND address=$2 AND role='admin'",
        [organizationId, owner.toLowerCase()],
      );
      if (!role.rows.length)
        throw new ClientError("Only organization admins can create funds", 403);
    }
    const id = randomUUID();
    const user = await db.query<{ display_name: string }>(
      "SELECT display_name FROM users WHERE address = $1",
      [owner.toLowerCase()],
    );
    await transaction(async (client) => {
      await client.query(
        "INSERT INTO drafts(id, owner_address, name, description, threshold, voting_duration, large_spend_bps, large_threshold, timelock, veto_threshold, organization_id, template, theme, policy_preset) VALUES($1,$2,$3,$4,2,$5,$6,$7,$8,$9,$10,$11,$12,$13)",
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
          organizationId,
          template,
          theme,
          policyPreset,
        ],
      );
      await client.query(
        "INSERT INTO draft_members(id, draft_id, address, display_name, accepted_at) VALUES($1,$2,$3,$4,now())",
        [randomUUID(), id, owner.toLowerCase(), user.rows[0]?.display_name ?? "Creator"],
      );
    });
    return { id, status: "draft", template, theme };
  });

  app.get("/drafts", async (request) => {
    const owner = await requireAddress(request);
    const result = await db.query(
      `SELECT d.*, ${fundMemberCountSql} FROM drafts d WHERE d.owner_address=$1 ORDER BY d.created_at DESC`,
      [owner.toLowerCase()],
    );
    return { drafts: result.rows.map((row) => fundFields(publicDraft(row))) };
  });

  app.get<{ Params: { id: string } }>("/drafts/:id", async (request) => {
    const owner = await requireAddress(request);
    const id = uuidOf(request.params.id, draftNotFound);
    const result = await db.query<ActivationDraft>(
      "SELECT * FROM drafts WHERE id = $1 AND owner_address = $2",
      [id, owner.toLowerCase()],
    );
    if (!result.rows[0]) throw new ClientError(draftNotFound, 404);
    const members = await db.query<{ address: string | null; accepted_at: unknown }>(
      "SELECT address, display_name, invite_token, accepted_at FROM draft_members WHERE draft_id = $1 ORDER BY accepted_at NULLS LAST",
      [id],
    );
    const friendInvites = await db.query<{
      id: string;
      address: string;
      display_name: string;
      username: string | null;
      expires_at: string;
    }>(
      `SELECT i.id, i.recipient AS address, u.display_name, p.username, i.expires_at
         FROM fund_friend_invites i
         JOIN users u ON u.address = i.recipient
         LEFT JOIN password_accounts p ON p.address = i.recipient
        WHERE i.draft_id = $1 AND i.role = 'approver' AND i.expires_at > now()
        ORDER BY i.expires_at DESC, i.id`,
      [id],
    );
    return {
      draft: fundFields(publicDraft(result.rows[0])),
      members: members.rows,
      friendInvites: friendInvites.rows,
      activation: activation(result.rows[0], members.rows, friendInvites.rows.length),
    };
  });

  app.post<{ Params: { id: string } }>("/drafts/:id/invites", async (request) => {
    const owner = await requireAddress(request),
      id = uuidOf(request.params.id, draftNotFound);
    return transaction(async (client) => {
      await lockDraft(client, id, owner);
      const count = await client.query<{ count: string }>(
        "SELECT count(*) FROM draft_members WHERE draft_id=$1",
        [id],
      );
      if (
        Number(count.rows[0]?.count ?? 0) + (await pendingApproverFriendInviteCount(client, id)) >=
        MAX_MEMBERS
      )
        throw new ClientError(`Limit reached: ${MAX_MEMBERS} approvers`);
      const token = randomUUID();
      await client.query("INSERT INTO draft_members(id,draft_id,invite_token) VALUES($1,$2,$3)", [
        randomUUID(),
        id,
        token,
      ]);
      return { inviteToken: token };
    });
  });
  app.get<{ Params: { token: string } }>("/invites/:token", async (request) => {
    const token = uuidOf(request.params.token, inviteNotFound);
    const result = await db.query(
      "SELECT d.name,d.description,d.fund_address,u.display_name AS inviter,m.accepted_at FROM draft_members m JOIN drafts d ON d.id=m.draft_id JOIN users u ON u.address=d.owner_address WHERE m.invite_token=$1",
      [token],
    );
    if (!result.rows[0]) throw new ClientError(inviteNotFound, 404);
    return { invite: result.rows[0] };
  });
  app.delete<{ Params: { id: string; token: string } }>(
    "/drafts/:id/invites/:token",
    async (request) => {
      const owner = await requireAddress(request),
        id = uuidOf(request.params.id, draftNotFound),
        token = uuidOf(request.params.token, inviteNotFound);
      return transaction(async (client) => {
        await lockDraft(client, id, owner);
        const removed = await client.query(
          "DELETE FROM draft_members WHERE draft_id=$1 AND invite_token=$2 AND accepted_at IS NULL RETURNING id",
          [id, token],
        );
        if (!removed.rows.length) throw new ClientError("Cannot cancel this invite");
        return { ok: true };
      });
    },
  );
  app.post<{ Params: { token: string } }>("/invites/:token/accept", async (request) => {
    const address = await requireAddress(request),
      token = uuidOf(request.params.token, inviteNotFound);
    const found = await db.query<{ draft_id: string }>(
      "SELECT draft_id FROM draft_members WHERE invite_token=$1",
      [token],
    );
    if (!found.rows[0]) throw new ClientError(inviteNotFound, 404);
    return transaction(async (client) => {
      const id = found.rows[0]?.draft_id;
      if (!id) throw new ClientError(inviteNotFound, 404);
      await lockDraft(client, id);
      const existing = await client.query(
        "SELECT 1 FROM draft_members WHERE draft_id=$1 AND address=$2",
        [id, address.toLowerCase()],
      );
      if (existing.rows.length) throw new ClientError("This wallet has already joined");
      const user = await client.query<{ display_name: string }>(
        "SELECT display_name FROM users WHERE address=$1",
        [address.toLowerCase()],
      );
      const accepted = await client.query(
        "UPDATE draft_members SET address=$1,display_name=$2,accepted_at=now() WHERE invite_token=$3 AND draft_id=$4 AND accepted_at IS NULL RETURNING id",
        [address.toLowerCase(), user.rows[0]?.display_name ?? "Approver", token, id],
      );
      if (!accepted.rows.length) throw new ClientError("This invite is no longer valid");
      await client.query("DELETE FROM fund_friend_invites WHERE draft_id=$1 AND recipient=$2", [
        id,
        address.toLowerCase(),
      ]);
      await normalizeThreshold(client, id);
      return { ok: true };
    });
  });
  app.patch<{ Params: { id: string } }>("/drafts/:id/threshold", async (request) => {
    const owner = await requireAddress(request),
      id = uuidOf(request.params.id, draftNotFound),
      threshold = numberOf(bodyOf(request).threshold, 2, MAX_MEMBERS, "Approval threshold");
    return transaction(async (client) => {
      await lockDraft(client, id, owner);
      const members = await client.query<{ count: string }>(
        "SELECT count(*) FROM draft_members WHERE draft_id=$1 AND accepted_at IS NOT NULL",
        [id],
      );
      if (!isValidThreshold(threshold, Number(members.rows[0]?.count ?? 0)))
        throw new ClientError("The threshold must be a strict majority of confirmed approvers");
      await client.query("UPDATE drafts SET threshold=$1 WHERE id=$2", [threshold, id]);
      return { ok: true };
    });
  });
  app.patch<{ Params: { id: string } }>("/drafts/:id/policy", async (request) => {
    const owner = await requireAddress(request),
      id = uuidOf(request.params.id, draftNotFound),
      body = bodyOf(request),
      policy = policyOf(body),
      policyPreset = presetOf(body.policyPreset);
    return transaction(async (client) => {
      await lockDraft(client, id, owner);
      await client.query(
        "UPDATE drafts SET large_spend_bps=$1,large_threshold=$2,timelock=$3,veto_threshold=$4,policy_preset=$5 WHERE id=$6",
        [
          policy.largeSpendBps,
          policy.largeThreshold,
          policy.timelock,
          policy.vetoThreshold,
          policyPreset,
          id,
        ],
      );
      return { ok: true };
    });
  });
  app.post<{ Params: { id: string } }>("/drafts/:id/activation", async (request) => {
    const owner = await requireAddress(request),
      id = uuidOf(request.params.id, draftNotFound);
    return transaction(async (client) => {
      const draft = await lockDraft(client, id, owner, true);
      const provided = bodyOf(request).activationToken;
      if (
        draft.activation_token_hash &&
        (!provided || hash(tokenOf(provided)) !== draft.activation_token_hash)
      )
        throw new ClientError("Another activation is in progress.", 409);
      const members = await client.query<{ address: string | null; accepted_at: unknown }>(
        "SELECT address,display_name,accepted_at FROM draft_members WHERE draft_id=$1 ORDER BY accepted_at,address",
        [id],
      );
      const ready = activation(
        { ...draft, activation_token_hash: null },
        members.rows,
        await pendingApproverFriendInviteCount(client, id),
      );
      if (!ready.ready) throw new ClientError(ready.reason ?? "Fund setup is incomplete.");
      const token = draft.activation_token_hash
        ? tokenOf(provided)
        : randomBytes(32).toString("hex");
      await client.query("UPDATE drafts SET activation_token_hash=$1 WHERE id=$2", [
        hash(token),
        id,
      ]);
      return { activationToken: token, draft: publicDraft(draft), members: members.rows };
    });
  });
  app.delete<{ Params: { id: string } }>("/drafts/:id/activation", async (request) => {
    const owner = await requireAddress(request),
      id = uuidOf(request.params.id, draftNotFound),
      token = tokenOf(bodyOf(request).activationToken);
    return transaction(async (client) => {
      const draft = await lockDraft(client, id, owner, true);
      if (!draft.activation_token_hash || hash(token) !== draft.activation_token_hash)
        throw new ClientError("This activation attempt cannot be canceled.", 409);
      await client.query("UPDATE drafts SET activation_token_hash=NULL WHERE id=$1", [id]);
      return { ok: true };
    });
  });
  app.post<{ Params: { id: string } }>("/drafts/:id/deployed", async (request) => {
    const owner = await requireAddress(request),
      id = uuidOf(request.params.id, draftNotFound),
      body = bodyOf(request);
    return transaction(async (client) => {
      const draft = await lockDraft(client, id, owner, true);
      if (
        draft.activation_token_hash &&
        hash(tokenOf(body.activationToken)) !== draft.activation_token_hash
      )
        throw new ClientError("Activation token does not match.", 409);
      const members = await client.query<{ address: string | null; accepted_at: unknown }>(
        "SELECT address,accepted_at FROM draft_members WHERE draft_id=$1",
        [id],
      );
      const ready = activation(
        { ...draft, activation_token_hash: null },
        members.rows,
        await pendingApproverFriendInviteCount(client, id),
      );
      if (!ready.ready) throw new ClientError(ready.reason ?? "Fund setup is incomplete.");
      const fundAddress = addressOf(body.fundAddress),
        transactionHash = hexOf(body.transactionHash, 32, "Transaction hash");
      const checked = await verifyDeployment({
        fundAddress,
        transactionHash,
        owner,
        name: draft.name,
        members: members.rows.map((member) => getAddress(member.address ?? "")),
        threshold: draft.threshold,
        votingDuration: draft.voting_duration,
        policy: {
          largeSpendBps: draft.large_spend_bps,
          largeThreshold: draft.large_threshold,
          timelock: draft.timelock,
          vetoThreshold: draft.veto_threshold,
        },
      });
      if (!checked.ok) throw new ClientError("The deployment transaction does not match the draft");
      await client.query(
        "UPDATE drafts SET fund_address=$1,transaction_hash=$2,activation_token_hash=NULL,factory_address=$3,fund_kind=$4 WHERE id=$5",
        [
          fundAddress.toLowerCase(),
          transactionHash,
          checked.factory.toLowerCase(),
          checked.kind,
          id,
        ],
      );
      await client.query("DELETE FROM fund_friend_invites WHERE draft_id=$1 AND role='approver'", [
        id,
      ]);
      return { fundAddress, status: "active", kind: checked.kind };
    });
  });

  app.get("/funds", async (request) => {
    const address = await requireAddress(request);
    const result = await db.query(
      `SELECT d.*, ${fundMemberCountSql} FROM drafts d WHERE d.fund_address IS NOT NULL
       AND EXISTS (SELECT 1 FROM (${fundParticipantsSql}) participant WHERE participant.address=$1)
       ORDER BY d.created_at DESC`,
      [address.toLowerCase()],
    );
    return { funds: result.rows.map(fundFields) };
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
        displayName: row.display_name ?? "Approvers",
      })),
    };
  });
}
