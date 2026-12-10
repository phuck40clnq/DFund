import type { FastifyInstance } from "fastify";
import { getAddress, type Address } from "viem";
import { memberExitReasons, sharedFundAbi } from "@dfund/shared";
import { publicClient } from "./chain.js";
import { db, transaction, type QueryClient } from "./db.js";
import { ClientError, bodyOf, requireAddress } from "./helpers.js";

// Notifications (docs/plan-1112/05-app.md §3.2, O16): reminders (M2) plus N-01, N-03, N-04 and N-08, which
// are derived from indexed SharedFund events each time a user opens the list. No background job.

const WINDOW_DAYS = 7;
const PAGE = 50;

type EventRow = {
  fund_address: string;
  block_number: string;
  block_time: Date | string;
  transaction_hash: string;
  log_index: number;
  event_name: string;
  args: Record<string, unknown>;
};

type Pending = {
  recipient: string;
  fund: string;
  kind: "N-01" | "N-03" | "N-04" | "N-08";
  proposalId: string | null;
  subject: string | null;
  dedupeKey: string;
  createdAt: string;
};

const lower = (value: unknown) => String(value ?? "").toLowerCase();
const iso = (value: Date | string) => new Date(value).toISOString();
const later = (a: EventRow, b: EventRow) =>
  BigInt(a.block_number) > BigInt(b.block_number) ||
  (a.block_number === b.block_number && a.log_index > b.log_index);

/** The O16 notifications a member of `fund` should have, from that fund's recent events. */
export function deriveNotifications(
  fund: string,
  recipient: string,
  events: EventRow[],
  now = Date.now(),
): Pending[] {
  const user = recipient.toLowerCase();
  const out: Pending[] = [];
  const key = (kind: string, ref: string) => `${kind}:${fund}:${ref}:${user}`;
  const base = { recipient: user, fund, subject: null };
  for (const event of events) {
    const id = event.args.id === undefined ? null : String(event.args.id);
    if (event.event_name === "ProposalCreated" && id && lower(event.args.proposer) !== user)
      out.push({
        ...base,
        kind: "N-01",
        proposalId: id,
        dedupeKey: key("N-01", id),
        createdAt: iso(event.block_time),
      });
    if (event.event_name === "ProposalApproved" && id) {
      out.push({
        ...base,
        kind: "N-03",
        proposalId: id,
        dedupeKey: key("N-03", id),
        createdAt: iso(event.block_time),
      });
      const executableAt = Number(event.args.executableAt) * 1000;
      const executionDeadline = Number(event.args.executionDeadline) * 1000;
      const ended = events.some(
        (other) =>
          later(other, event) &&
          (other.event_name === "EpochAdvanced" ||
            (String(other.args.id) === id &&
              ["ProposalExecuted", "ProposalVetoed", "ProposalCancelled"].includes(
                other.event_name,
              ))),
      );
      if (executableAt <= now && now < executionDeadline && !ended)
        out.push({
          ...base,
          kind: "N-04",
          proposalId: id,
          dedupeKey: key("N-04", id),
          createdAt: new Date(executableAt).toISOString(),
        });
    }
    if (event.event_name === "MemberExited") {
      const reason = Number(event.args.reason);
      const member = lower(event.args.member);
      if (
        member !== user &&
        (reason === memberExitReasons.left || reason === memberExitReasons.removed)
      )
        out.push({
          ...base,
          kind: "N-08",
          proposalId: null,
          subject: member,
          dedupeKey: key("N-08", `${event.transaction_hash}:${event.log_index}`),
          createdAt: iso(event.block_time),
        });
    }
  }
  return out;
}

async function memberFunds(user: Address) {
  const funds = await db.query<{ fund_address: string }>(
    "SELECT fund_address FROM drafts WHERE fund_kind = 'shared' AND fund_address IS NOT NULL",
  );
  const checks = await Promise.all(
    funds.rows.map(async ({ fund_address }) => {
      const member = await publicClient
        .readContract({
          address: getAddress(fund_address),
          abi: sharedFundAbi,
          functionName: "isMember",
          args: [user],
        })
        .catch(() => false);
      return member ? fund_address : null;
    }),
  );
  return checks.filter((fund): fund is string => fund !== null);
}

async function unreadCount(client: QueryClient, user: string) {
  const result = await client.query<{ count: string }>(
    "SELECT count(*) FROM notifications WHERE recipient = $1 AND read_at IS NULL",
    [user],
  );
  return Number(result.rows[0]?.count ?? 0);
}

type NotificationRow = {
  id: string;
  kind: string;
  fund_address: string;
  fund_name: string | null;
  fund_theme: string | null;
  proposal_id: string | null;
  sender: string | null;
  sender_name: string | null;
  subject: string | null;
  subject_name: string | null;
  exit_reason: number | null;
  created_at: Date | string;
  read_at: Date | string | null;
};

const person = (address: string | null, name: string | null) =>
  address ? { address: getAddress(address), displayName: name } : null;

export function registerNotificationRoutes(app: FastifyInstance) {
  app.get("/notifications", async (request) => {
    const user = (await requireAddress(request)).toLowerCase();
    const funds = await memberFunds(getAddress(user));
    return transaction(async (client) => {
      if (funds.length) {
        const events = await client.query<EventRow>(
          `SELECT fund_address, block_number, block_time, transaction_hash, log_index, event_name, args
             FROM fund_events
            WHERE fund_address = ANY($1) AND block_time >= now() - interval '${WINDOW_DAYS} days'
            ORDER BY block_number, log_index`,
          [funds],
        );
        for (const fund of funds) {
          const own = events.rows.filter((event) => event.fund_address === fund);
          for (const item of deriveNotifications(fund, user, own))
            await client.query(
              `INSERT INTO notifications(recipient, fund_address, kind, proposal_id, subject, dedupe_key, created_at)
               VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (dedupe_key) DO NOTHING`,
              [
                item.recipient,
                item.fund,
                item.kind,
                item.proposalId,
                item.subject,
                item.dedupeKey,
                item.createdAt,
              ],
            );
        }
      }
      const rows = await client.query<NotificationRow>(
        `SELECT n.id, n.kind, n.fund_address, d.name AS fund_name, d.theme AS fund_theme,
                n.proposal_id::text AS proposal_id, n.sender, s.display_name AS sender_name,
                n.subject, t.display_name AS subject_name,
                (SELECT (e.args->>'reason')::integer FROM fund_events e
                  WHERE n.kind = 'N-08' AND e.fund_address = n.fund_address
                    AND e.transaction_hash || ':' || e.log_index = split_part(n.dedupe_key, ':', 3) || ':' || split_part(n.dedupe_key, ':', 4)
                  LIMIT 1) AS exit_reason,
                n.created_at, n.read_at
           FROM notifications n
           LEFT JOIN drafts d ON d.fund_address = n.fund_address
           LEFT JOIN users s ON s.address = n.sender
           LEFT JOIN users t ON t.address = n.subject
          WHERE n.recipient = $1
          ORDER BY n.created_at DESC, n.id LIMIT ${PAGE}`,
        [user],
      );
      return {
        notifications: rows.rows.map((row) => ({
          id: row.id,
          kind: row.kind,
          fund: {
            address: getAddress(row.fund_address),
            name: row.fund_name,
            theme: row.fund_theme,
          },
          proposalId: row.proposal_id,
          sender: person(row.sender, row.sender_name),
          subject: person(row.subject, row.subject_name),
          ...(row.kind === "N-08"
            ? { exit: row.exit_reason === memberExitReasons.removed ? "removed" : "left" }
            : {}),
          createdAt: iso(row.created_at),
          readAt: row.read_at ? iso(row.read_at) : null,
        })),
        unread: await unreadCount(client, user),
      };
    });
  });

  app.post("/notifications/read", async (request) => {
    const user = (await requireAddress(request)).toLowerCase();
    const body = bodyOf(request);
    if (body.all === true) {
      await db.query(
        "UPDATE notifications SET read_at = now() WHERE recipient = $1 AND read_at IS NULL",
        [user],
      );
    } else {
      const ids = body.ids;
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (
        !Array.isArray(ids) ||
        ids.length < 1 ||
        ids.length > PAGE ||
        !ids.every((id) => typeof id === "string" && uuid.test(id))
      )
        throw new ClientError("Send 1 to 50 notification IDs, or all: true");
      await db.query(
        "UPDATE notifications SET read_at = now() WHERE recipient = $1 AND id = ANY($2::uuid[]) AND read_at IS NULL",
        [user, ids],
      );
    }
    return { unread: await unreadCount(db, user) };
  });
}
