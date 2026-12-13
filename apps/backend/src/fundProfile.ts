import type { FastifyInstance } from "fastify";
import { getAddress, isAddress, type Address } from "viem";
import { sharedFundAbi } from "@dfund/shared";
import { publicClient } from "./chain.js";
import { db, transaction } from "./db.js";
import { goalOf } from "./drafts.js";
import { ClientError, addressOf, bodyOf, requireAddress } from "./helpers.js";

// Profile, contribution goal (M1) and reminders (M2) of a fund: app data only, never money (R-74).
// See docs/plan-1112/05-app.md §3.1, §3.2 and §7.

const fundNotFound = "Fund not found";
const MAX_GOAL = 10n ** 15n;
const HOUR = 60 * 60_000;
const REMINDER_WINDOW = 24 * HOUR;

type FundRow = {
  id: string;
  fund_address: string;
  name: string;
  description: string;
  template: string;
  theme: string;
  fund_kind: string | null;
  organization_id: string | null;
  goal_amount: string | null;
  goal_deadline: Date | string | null;
  goal_updated_by: string | null;
  goal_updated_at: Date | string | null;
};

async function fundOf(rawAddress: unknown) {
  const fund = addressOf(rawAddress);
  const result = await db.query<FundRow>("SELECT * FROM drafts WHERE fund_address = $1", [
    fund.toLowerCase(),
  ]);
  const row = result.rows[0];
  if (!row) throw new ClientError(fundNotFound, 404);
  return { fund, row };
}

function requireShared(row: FundRow, message: string) {
  if (row.fund_kind !== "shared") throw new ClientError(message, 409);
}

/** Membership is read from the contract while handling the request, never from the app's copy. */
async function isMemberOnChain(fund: Address, account: Address) {
  return publicClient
    .readContract({ address: fund, abi: sharedFundAbi, functionName: "isMember", args: [account] })
    .catch(() => false);
}

async function requireMemberOnChain(fund: Address, account: Address) {
  if (!(await isMemberOnChain(fund, account)))
    throw new ClientError("Only members of this fund can do this", 403);
}

function goalAmountOf(value: unknown) {
  if (typeof value !== "string" || !/^[1-9]\d{0,15}$/.test(value) || BigInt(value) > MAX_GOAL)
    throw new ClientError("The goal must be a whole amount between 1 and 10^15 base units");
  return value;
}

function goalDeadlineOf(value: unknown) {
  const time = typeof value === "string" ? Date.parse(value) : Number.NaN;
  const now = Date.now();
  if (!Number.isFinite(time) || time < now + HOUR || time > now + 365 * 24 * HOUR)
    throw new ClientError("The goal deadline must be between 1 hour and 365 days from now");
  return new Date(time).toISOString();
}

export function registerFundProfileRoutes(app: FastifyInstance) {
  app.get<{ Params: { address: string } }>("/funds/:address/profile", async (request) => {
    await requireAddress(request);
    const { fund, row } = await fundOf(request.params.address);
    return {
      fundAddress: fund,
      name: row.name,
      description: row.description,
      template: row.template,
      theme: row.theme,
      kind: row.fund_kind,
      organizationId: row.organization_id,
      goal: goalOf(row),
    };
  });

  app.put<{ Params: { address: string } }>("/funds/:address/goal", async (request) => {
    const user = await requireAddress(request);
    const { fund, row } = await fundOf(request.params.address);
    requireShared(row, "Contribution goals are only available for new funds.");
    const body = bodyOf(request);
    const amount = goalAmountOf(body.amount);
    const deadline = goalDeadlineOf(body.deadline);
    await requireMemberOnChain(fund, user);
    const closed = await publicClient
      .readContract({ address: fund, abi: sharedFundAbi, functionName: "closed" })
      .catch(() => false);
    if (closed) throw new ClientError("This fund has been dissolved.", 409);
    const updated = await db.query<FundRow>(
      "UPDATE drafts SET goal_amount=$1, goal_deadline=$2, goal_updated_by=$3, goal_updated_at=now() WHERE id=$4 RETURNING *",
      [amount, deadline, user.toLowerCase(), row.id],
    );
    return { goal: updated.rows[0] ? goalOf(updated.rows[0]) : null };
  });

  app.delete<{ Params: { address: string } }>("/funds/:address/goal", async (request) => {
    const user = await requireAddress(request);
    const { fund, row } = await fundOf(request.params.address);
    requireShared(row, "Contribution goals are only available for new funds.");
    await requireMemberOnChain(fund, user);
    await db.query(
      "UPDATE drafts SET goal_amount=NULL, goal_deadline=NULL, goal_updated_by=$1, goal_updated_at=now() WHERE id=$2",
      [user.toLowerCase(), row.id],
    );
    return { goal: null };
  });

  // The checks run in the order of 05-app.md §7, so each failure has one clear answer.
  app.post<{ Params: { address: string } }>("/funds/:address/reminders", async (request, reply) => {
    const user = await requireAddress(request);
    const { fund, row } = await fundOf(request.params.address);
    requireShared(row, "Reminders are only available for new funds.");
    const raw = bodyOf(request).member;
    if (typeof raw !== "string" || !isAddress(raw)) throw new ClientError("Invalid member");
    const member = getAddress(raw);
    if (member === user) throw new ClientError("You cannot remind yourself");
    await requireMemberOnChain(fund, user);
    if (!(await isMemberOnChain(fund, member)))
      throw new ClientError("This person is not a member of the fund");
    const contributed = await publicClient.readContract({
      address: fund,
      abi: sharedFundAbi,
      functionName: "contributedBy",
      args: [member],
    });
    if (contributed > 0n) throw new ClientError("This member has already contributed.", 409);
    const account = await db.query("SELECT 1 FROM users WHERE address = $1", [
      member.toLowerCase(),
    ]);
    if (!account.rows.length)
      throw new ClientError("This member has no DFund account to notify.", 404);
    // R-71: one reminder per sender, member and fund in any 24 hours. Check and insert together.
    const outcome = await transaction(async (client) => {
      const recent = await client.query<{ created_at: Date | string }>(
        `SELECT created_at FROM notifications
            WHERE kind='reminder' AND fund_address=$1 AND sender=$2 AND recipient=$3
              AND created_at > now() - interval '24 hours'
            ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [fund.toLowerCase(), user.toLowerCase(), member.toLowerCase()],
      );
      const last = recent.rows[0];
      if (last) {
        const nextAllowed = new Date(last.created_at).getTime() + REMINDER_WINDOW;
        return { retryAfter: Math.max(1, Math.ceil((nextAllowed - Date.now()) / 1000)) };
      }
      const inserted = await client.query<{ id: string; created_at: Date | string }>(
        "INSERT INTO notifications(recipient, sender, fund_address, kind) VALUES($1,$2,$3,'reminder') RETURNING id, created_at",
        [member.toLowerCase(), user.toLowerCase(), fund.toLowerCase()],
      );
      return { created: inserted.rows[0] };
    });
    if ("retryAfter" in outcome)
      return reply.code(429).send({
        error: "You already reminded this member in the last 24 hours.",
        retryAfter: outcome.retryAfter,
      });
    if (!outcome.created) throw new Error("Reminder was not saved");
    const createdAt = new Date(outcome.created.created_at);
    return reply.code(201).send({
      id: outcome.created.id,
      createdAt: createdAt.toISOString(),
      nextAllowedAt: new Date(createdAt.getTime() + REMINDER_WINDOW).toISOString(),
    });
  });

  app.get<{ Params: { address: string } }>("/funds/:address/reminders/mine", async (request) => {
    const user = await requireAddress(request);
    const { fund } = await fundOf(request.params.address);
    const result = await db.query<{ recipient: string; created_at: Date | string }>(
      `SELECT DISTINCT ON (recipient) recipient, created_at FROM notifications
        WHERE kind='reminder' AND fund_address=$1 AND sender=$2 AND created_at > now() - interval '24 hours'
        ORDER BY recipient, created_at DESC`,
      [fund.toLowerCase(), user.toLowerCase()],
    );
    return {
      reminders: result.rows.map((row) => ({
        member: getAddress(row.recipient),
        nextAllowedAt: new Date(new Date(row.created_at).getTime() + REMINDER_WINDOW).toISOString(),
      })),
    };
  });
}
