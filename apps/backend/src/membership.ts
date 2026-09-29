import { randomUUID } from "node:crypto";
import { getAddress, type Address } from "viem";
import { fundAbi } from "@dfund/shared";
import { publicClient } from "./chain.js";
import { transaction } from "./db.js";

/**
 * Members can join or leave after a fund is deployed, and only the contract knows who they are.
 * This makes the server's copy (used for sign-in scoped access, names and the fund list) follow the
 * chain, so the server can never grant or keep access the contract does not.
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
        [randomUUID(), draftId, member, user.rows[0]?.display_name ?? "Thành viên"],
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
