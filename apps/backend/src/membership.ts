import { randomUUID } from "node:crypto";
import { getAddress, type Address } from "viem";
import { clampThreshold, fundAbi } from "@dfund/shared";
import { publicClient } from "./chain.js";
import { transaction, type QueryClient } from "./db.js";

// Fund-list queries use the alias d. Organization members join the active fund's
// community; approvers also belong, including those outside the organization.
// Pending invitations never count, and holding both roles still counts once.
export const fundParticipantsSql = `
    SELECT m.address FROM draft_members m
      WHERE m.draft_id=d.id AND m.accepted_at IS NOT NULL AND m.address IS NOT NULL
    UNION ALL
    SELECT o.address FROM organization_members o
      WHERE o.organization_id=d.organization_id AND d.fund_address IS NOT NULL
    UNION ALL
    SELECT c.address FROM fund_community_members c
      WHERE c.draft_id=d.id AND d.fund_address IS NOT NULL`;

export const fundMemberCountSql = `(
  SELECT count(DISTINCT lower(participant.address))::integer
  FROM (${fundParticipantsSql}) participant
) AS member_count`;

/** Lifts a saved threshold back to a valid majority after members join or leave. */
export async function normalizeThreshold(client: QueryClient, draftId: string) {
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

/**
 * Approver seats can change after deployment. Keep their indexed roster in sync
 * with the contract for permissions, names and fund discovery. Organization
 * membership remains a separate off-chain community role in V2 treasuries.
 */
export async function reconcileMembers(fundAddress: Address) {
  const address = getAddress(fundAddress);
  const [members, threshold] = await Promise.all([
    publicClient.readContract({ address, abi: fundAbi, functionName: "members" }),
    publicClient.readContract({ address, abi: fundAbi, functionName: "threshold" }),
  ]);
  const onChain = new Set(members.map((member) => member.toLowerCase()));
  await transaction(async (client) => {
    const draft = await client.query<{ id: string }>(
      "SELECT id FROM drafts WHERE fund_address = $1",
      [address.toLowerCase()],
    );
    const draftId = draft.rows[0]?.id;
    if (!draftId) return;
    const known = await client.query<{ address: string | null }>(
      "SELECT address FROM draft_members WHERE draft_id = $1 AND address IS NOT NULL",
      [draftId],
    );
    const present = new Set(known.rows.map((row) => (row.address ?? "").toLowerCase()));
    for (const member of onChain) {
      if (present.has(member)) continue;
      const user = await client.query<{ display_name: string }>(
        "SELECT display_name FROM users WHERE address = $1",
        [member],
      );
      await client.query(
        "INSERT INTO draft_members(id, draft_id, address, display_name, accepted_at) VALUES($1,$2,$3,$4,now()) ON CONFLICT DO NOTHING",
        [randomUUID(), draftId, member, user.rows[0]?.display_name ?? "Approvers"],
      );
    }
    for (const member of present) {
      if (!onChain.has(member))
        await client.query("DELETE FROM draft_members WHERE draft_id = $1 AND address = $2", [
          draftId,
          member,
        ]);
    }
    await client.query("UPDATE drafts SET threshold = $1 WHERE id = $2", [
      Number(threshold),
      draftId,
    ]);
  });
}
