import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { getAddress } from "viem";
import {
  ProposalState,
  fundAbi,
  sharedFundAbi,
  sharedProposalStates,
  treasuryAbi,
  parseTokenAmount,
  fundingRequestDigest as digestOf,
} from "@dfund/shared";
import { db, transaction } from "./db.js";
import { detectContractKind, isSharedFund, publicClient } from "./chain.js";
import { reconcileMembers, fundParticipantsSql } from "./membership.js";
import {
  ClientError,
  addressOf,
  bodyOf,
  requireAddress,
  requireFundMember,
  textOf,
  uuidOf,
} from "./helpers.js";

type RequestRow = {
  id: string;
  fund_address: string;
  creator: string;
  title: string;
  details: string;
  recipient: string;
  amount: string;
  digest: string;
  version: number;
  status: string;
  proposal_id: string | null;
};
async function approver(fund: string, user: string) {
  return publicClient.readContract({
    address: getAddress(fund),
    abi: fundAbi,
    functionName: "isMember",
    args: [getAddress(user)],
  });
}

export function registerRequestRoutes(app: FastifyInstance) {
  app.get<{ Params: { address: string } }>("/funds/:address/recipients", async (request) => {
    const { fund, user } = await requireFundMember(request, request.params.address);
    await reconcileMembers(fund).catch(() => undefined);
    const rows = await db.query<{ address: string; username: string | null; displayName: string }>(
      `SELECT u.address,p.username,u.display_name AS "displayName"
       FROM users u LEFT JOIN password_accounts p ON p.address=u.address
       WHERE u.address=$2 OR EXISTS (
         SELECT 1 FROM drafts d WHERE d.fund_address=$1
         AND EXISTS (SELECT 1 FROM (${fundParticipantsSql}) participant WHERE participant.address=u.address)
       ) ORDER BY lower(COALESCE(p.username,u.display_name)),u.address`,
      [fund.toLowerCase(), user.toLowerCase()],
    );
    return { recipients: rows.rows };
  });
  app.get<{ Params: { address: string; proposalId: string } }>(
    "/funds/:address/proposals/:proposalId/request",
    async (request) => {
      const { fund } = await requireFundMember(request, request.params.address);
      if (!/^\d{1,18}$/.test(request.params.proposalId))
        throw new ClientError("Invalid proposal ID");
      const result = await db.query<RequestRow>(
        "SELECT * FROM funding_requests WHERE fund_address=$1 AND proposal_id=$2",
        [fund.toLowerCase(), request.params.proposalId],
      );
      return { request: result.rows[0] ?? null };
    },
  );
  app.get<{ Params: { address: string } }>("/funds/:address/requests", async (request) => {
    const { fund, user } = await requireFundMember(request, request.params.address);
    const rows = await db.query(
      "SELECT r.*,u.display_name FROM funding_requests r JOIN users u ON u.address=r.creator WHERE fund_address=$1 ORDER BY r.created_at DESC",
      [fund.toLowerCase()],
    );
    return { requests: rows.rows, canReview: await approver(fund, user) };
  });
  app.post<{ Params: { address: string } }>("/funds/:address/requests", async (request) => {
    const { fund, user } = await requireFundMember(request, request.params.address),
      body = bodyOf(request);
    // R-76: requests work for SharedFund (checked first, 05-app.md §2.6) and for the old club treasury.
    if ((await detectContractKind(fund)) === "legacy-plain")
      throw new ClientError(
        "Requests require an organization treasury. Create a new V2 fund to use this workflow.",
      );
    const title = textOf(body.title, 2, 80, "Title"),
      details = textOf(body.details, 10, 5000, "Details"),
      recipient = addressOf(body.recipient).toLowerCase();
    if (Buffer.byteLength(title, "utf8") > 280)
      throw new ClientError("Use a shorter title so it fits in the on-chain proposal");
    if (recipient === fund.toLowerCase())
      throw new ClientError("The recipient cannot be the fund itself");
    let amount: string;
    try {
      amount = parseTokenAmount(String(body.amount ?? "")).toString();
    } catch {
      throw new ClientError("Enter a positive amount ($) with at most 6 decimal places");
    }
    const row = {
      id: randomUUID(),
      fund_address: fund.toLowerCase(),
      creator: user.toLowerCase(),
      title,
      details,
      recipient,
      amount,
      version: 1,
    };
    await db.query(
      "INSERT INTO funding_requests(id,fund_address,creator,title,details,recipient,amount,digest) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [row.id, row.fund_address, row.creator, title, details, recipient, amount, digestOf(row)],
    );
    return { id: row.id };
  });
  app.get<{ Params: { id: string } }>("/requests/:id", async (request) => {
    const id = uuidOf(request.params.id, "Request not found"),
      result = await db.query<RequestRow>("SELECT * FROM funding_requests WHERE id=$1", [id]);
    const row = result.rows[0];
    if (!row) throw new ClientError("Request not found", 404);
    const { user } = await requireFundMember(request, row.fund_address);
    const comments = await db.query(
      "SELECT c.*,u.display_name FROM request_comments c JOIN users u ON u.address=c.author WHERE c.request_id=$1 ORDER BY c.created_at",
      [id],
    );
    return {
      request: row,
      comments: comments.rows,
      canReview: await approver(row.fund_address, user),
      // Tells the web which state numbering `proposalState` uses.
      fundKind: (await isSharedFund(getAddress(row.fund_address))) ? "shared" : "legacy",
      proposalState:
        row.proposal_id === null
          ? null
          : Number(
              await publicClient.readContract({
                address: getAddress(row.fund_address),
                abi: fundAbi,
                functionName: "state",
                args: [BigInt(row.proposal_id)],
              }),
            ),
    };
  });
  app.post<{ Params: { id: string } }>("/requests/:id/comments", async (request) => {
    const id = uuidOf(request.params.id, "Request not found"),
      row = (await db.query<RequestRow>("SELECT * FROM funding_requests WHERE id=$1", [id]))
        .rows[0];
    if (!row) throw new ClientError("Request not found", 404);
    const { user } = await requireFundMember(request, row.fund_address);
    await db.query("INSERT INTO request_comments(id,request_id,author,body) VALUES($1,$2,$3,$4)", [
      randomUUID(),
      id,
      user.toLowerCase(),
      textOf(bodyOf(request).body, 1, 2000, "Comment"),
    ]);
    return { ok: true };
  });
  app.post<{ Params: { id: string } }>("/requests/:id/review", async (request) => {
    const id = uuidOf(request.params.id, "Request not found"),
      body = bodyOf(request),
      user = await requireAddress(request);
    if (!["ready", "changes_requested", "declined"].includes(String(body.status)))
      throw new ClientError("Invalid review decision");
    const row = (await db.query<RequestRow>("SELECT * FROM funding_requests WHERE id=$1", [id]))
      .rows[0];
    if (!row) throw new ClientError("Request not found", 404);
    if (!(await approver(row.fund_address, user)))
      throw new ClientError("Only fund approvers can review requests", 403);
    const note = textOf(body.note ?? "", 0, 2000, "Review note");
    const result = await db.query(
      "UPDATE funding_requests SET status=$2,review_note=$3,updated_at=now() WHERE id=$1 AND status IN ('submitted','changes_requested','ready') RETURNING id",
      [id, body.status, note],
    );
    if (!result.rows[0]) throw new ClientError("This request is already locked or declined", 409);
    return { ok: true };
  });
  app.patch<{ Params: { id: string } }>("/requests/:id", async (request) => {
    const id = uuidOf(request.params.id, "Request not found"),
      user = await requireAddress(request),
      body = bodyOf(request);
    const existing = (
      await db.query<RequestRow>("SELECT * FROM funding_requests WHERE id=$1", [id])
    ).rows[0];
    if (!existing) throw new ClientError("Request not found", 404);
    await requireFundMember(request, existing.fund_address);
    return transaction(async (client) => {
      const row = (
        await client.query<RequestRow>("SELECT * FROM funding_requests WHERE id=$1 FOR UPDATE", [
          id,
        ])
      ).rows[0];
      if (!row) throw new ClientError("Request not found", 404);
      if (
        row.creator !== user.toLowerCase() ||
        !["submitted", "changes_requested"].includes(row.status)
      )
        throw new ClientError("Only the author can edit a request before review", 403);
      row.details = textOf(body.details, 10, 5000, "Details");
      row.version += 1;
      await client.query(
        "UPDATE funding_requests SET details=$2,version=$3,digest=$4,status='submitted',updated_at=now() WHERE id=$1",
        [id, row.details, row.version, digestOf(row)],
      );
      return { ok: true };
    });
  });
  app.post<{ Params: { id: string } }>("/requests/:id/link", async (request) => {
    const id = uuidOf(request.params.id, "Request not found"),
      user = await requireAddress(request),
      raw = String(bodyOf(request).proposalId ?? "");
    if (!/^\d{1,18}$/.test(raw)) throw new ClientError("Invalid proposal ID");
    const row = (await db.query<RequestRow>("SELECT * FROM funding_requests WHERE id=$1", [id]))
      .rows[0];
    if (!row) throw new ClientError("Request not found", 404);
    if (!(await approver(row.fund_address, user)))
      throw new ClientError("Only approvers can link a proposal", 403);
    const address = getAddress(row.fund_address),
      proposalId = BigInt(raw);
    const [proposal, digest] = await Promise.all([
      publicClient.readContract({
        address,
        abi: fundAbi,
        functionName: "getProposal",
        args: [proposalId],
      }),
      publicClient.readContract({
        address,
        abi: (await isSharedFund(address)) ? sharedFundAbi : treasuryAbi,
        functionName: "requestHash",
        args: [proposalId],
      }),
    ]);
    if (
      digest !== row.digest ||
      digest !== digestOf(row) ||
      proposal.recipient.toLowerCase() !== row.recipient ||
      proposal.amount !== BigInt(row.amount) ||
      proposal.kind !== 0
    )
      throw new ClientError("The on-chain proposal does not match this request");
    const linked = await db.query(
      "UPDATE funding_requests SET status='linked',proposal_id=$2,updated_at=now() WHERE id=$1 AND status='ready' AND digest=$3 RETURNING id",
      [id, raw, row.digest],
    );
    if (!linked.rows[0]) throw new ClientError("This request changed or is already linked", 409);
    return { proposalId: raw };
  });
  app.post<{ Params: { id: string } }>("/requests/:id/result", async (request) => {
    const id = uuidOf(request.params.id, "Request not found"),
      user = await requireAddress(request);
    const row = (await db.query<RequestRow>("SELECT * FROM funding_requests WHERE id=$1", [id]))
      .rows[0];
    if (!row || row.creator !== user.toLowerCase() || row.proposal_id === null)
      throw new ClientError("Only the author of a funded request can submit its outcome", 403);
    await requireFundMember(request, row.fund_address);
    const state = await publicClient.readContract({
      address: getAddress(row.fund_address),
      abi: fundAbi,
      functionName: "state",
      args: [BigInt(row.proposal_id)],
    });
    // The two contracts number their states differently (SharedFund.State vs CommunityFund.State).
    const executed = (await isSharedFund(getAddress(row.fund_address)))
      ? sharedProposalStates.indexOf("Executed")
      : ProposalState.Executed;
    if (Number(state) !== executed)
      throw new ClientError("The payment must be executed before reporting its outcome");
    await db.query("UPDATE funding_requests SET result=$2,updated_at=now() WHERE id=$1", [
      id,
      textOf(bodyOf(request).result, 10, 5000, "Outcome"),
    ]);
    return { ok: true };
  });
}
