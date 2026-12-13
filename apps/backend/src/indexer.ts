import type { FastifyInstance, FastifyRequest } from "fastify";
import { decodeEventLog, getAddress, type Hex } from "viem";
import { fundEventAbi, sharedFundEventAbi } from "@dfund/shared";
import { publicClient } from "./chain.js";
import { db, transaction } from "./db.js";
import { ClientError, addressOf, requireAddress, requireFundMember } from "./helpers.js";
import { reconcileMembers } from "./membership.js";

const encodeArgs = (value: unknown) =>
  JSON.stringify(value, (_key, item: unknown) =>
    typeof item === "bigint" ? item.toString() : item,
  );

type IndexedFund = { fund_address: string; transaction_hash: string; fund_kind?: string | null };
type DecodedEvent = { eventName: string; args: unknown };

/** A SharedFund log the indexer cannot decode stops that fund's sync, so no event is ever skipped (05 §2.5). */
export class UnknownFundLogError extends Error {
  constructor(
    readonly fund: string,
    readonly topic0: string,
  ) {
    super(`Unknown event ${topic0} from fund ${fund}`);
  }
}

/** Decodes one log with the ABI of the fund's kind; `null` means an old-fund log to skip, as before. */
export function decodeFundLog(
  kind: string | null | undefined,
  fund: string,
  log: { data: Hex; topics: readonly Hex[] },
): DecodedEvent | null {
  const topics = [...log.topics] as [Hex, ...Hex[]];
  if (kind === "shared") {
    try {
      return decodeEventLog({ abi: sharedFundEventAbi, data: log.data, topics });
    } catch {
      throw new UnknownFundLogError(fund, topics[0]);
    }
  }
  try {
    return decodeEventLog({ abi: fundEventAbi, data: log.data, topics });
  } catch {
    return null;
  }
}

export async function syncFund(fund: IndexedFund) {
  const address = getAddress(fund.fund_address);
  const deployment = await publicClient.getTransactionReceipt({
    hash: fund.transaction_hash as Hex,
  });
  // viem caches the block number for a few seconds by default, which would hide the newest blocks.
  const latest = await publicClient.getBlockNumber({ cacheTime: 0 });
  const cursor = await db.query<{ last_block: string }>(
    "SELECT last_block FROM fund_event_cursor WHERE fund_address = $1",
    [address.toLowerCase()],
  );
  const previous = cursor.rows[0] ? BigInt(cursor.rows[0].last_block) : deployment.blockNumber - 1n;
  // Re-read the last 12 blocks so a shallow reorg on a public network is corrected.
  let start = previous > 12n ? previous - 12n : deployment.blockNumber;
  if (start < deployment.blockNumber) start = deployment.blockNumber;
  const blockTimes = new Map<bigint, string>();
  const blockTime = async (blockNumber: bigint) => {
    let time = blockTimes.get(blockNumber);
    if (!time) {
      const block = await publicClient.getBlock({ blockNumber });
      time = new Date(Number(block.timestamp) * 1000).toISOString();
      blockTimes.set(blockNumber, time);
    }
    return time;
  };
  // https://sepolia.base.org refuses eth_getLogs over more than 200 blocks.
  for (let from = start; from <= latest; from += 200n) {
    const to = from + 199n > latest ? latest : from + 199n;
    const logs = await publicClient.getLogs({ address, fromBlock: from, toBlock: to });
    const rows: { log: (typeof logs)[number]; event: DecodedEvent; time: string }[] = [];
    for (const log of logs) {
      if (!log.topics.length) {
        if (fund.fund_kind === "shared") throw new UnknownFundLogError(address, "none");
        continue;
      }
      const event = decodeFundLog(fund.fund_kind, address, log);
      if (event) rows.push({ log, event, time: await blockTime(log.blockNumber) });
    }
    await transaction(async (client) => {
      await client.query(
        "DELETE FROM fund_events WHERE fund_address = $1 AND block_number BETWEEN $2 AND $3",
        [address.toLowerCase(), from.toString(), to.toString()],
      );
      for (const { log, event, time } of rows) {
        await client.query(
          "INSERT INTO fund_events(fund_address, block_number, block_hash, block_time, transaction_hash, log_index, event_name, args) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
          [
            address.toLowerCase(),
            log.blockNumber.toString(),
            log.blockHash,
            time,
            log.transactionHash,
            log.logIndex,
            event.eventName,
            encodeArgs(event.args),
          ],
        );
      }
      await client.query(
        "INSERT INTO fund_event_cursor(fund_address,last_block) VALUES($1,$2) ON CONFLICT(fund_address) DO UPDATE SET last_block = $2",
        [address.toLowerCase(), to.toString()],
      );
    });
  }
  await reconcileMembers(address);
}

// One in-flight sync per fund, shared by the timer and on-demand history requests.
const running = new Map<string, Promise<void>>();
function syncOnce(fund: IndexedFund) {
  const key = fund.fund_address.toLowerCase();
  let task = running.get(key);
  if (!task) {
    task = syncFund(fund).finally(() => running.delete(key));
    running.set(key, task);
  }
  return task;
}

// An in-flight sync may have read the chain head before the caller's latest transaction, so
// an on-demand read waits for one that starts afterwards. Concurrent callers share that one.
const queued = new Map<string, Promise<void>>();
function syncFromNow(fund: IndexedFund) {
  const key = fund.fund_address.toLowerCase();
  const current = running.get(key);
  if (!current) return syncOnce(fund);
  let next = queued.get(key);
  if (!next) {
    next = current
      .catch(() => undefined)
      .then(() => {
        queued.delete(key);
        return syncOnce(fund);
      });
    queued.set(key, next);
  }
  return next;
}

export async function syncAllFunds(app: FastifyInstance) {
  try {
    const result = await db.query<IndexedFund>(
      "SELECT fund_address, transaction_hash, fund_kind FROM drafts WHERE fund_address IS NOT NULL AND transaction_hash IS NOT NULL",
    );
    for (const fund of result.rows) {
      try {
        await syncOnce(fund);
      } catch (error) {
        const topic0 = error instanceof UnknownFundLogError ? error.topic0 : undefined;
        app.log.error({ error, fund: fund.fund_address, topic0 }, "Fund event sync failed");
      }
    }
  } catch (error) {
    app.log.error({ error }, "Could not sync blockchain activity");
  }
}

/**
 * Brings the indexed events of a deployed fund up to date. Serves fresh data when the node answers
 * quickly and reports `stale` when it did not, so callers can still answer from what is indexed.
 */
export async function refreshFund(app: FastifyInstance, fund: string): Promise<{ stale: boolean }> {
  const deployed = await db.query<IndexedFund>(
    "SELECT fund_address, transaction_hash, fund_kind FROM drafts WHERE fund_address = $1 AND transaction_hash IS NOT NULL",
    [fund.toLowerCase()],
  );
  if (!deployed.rows[0]) return { stale: false };
  const sync = syncFromNow(deployed.rows[0]).then(
    () => true,
    (error: unknown) => {
      app.log.warn({ error, fund }, "On-demand sync failed");
      return false;
    },
  );
  const timeout = new Promise<false>((resolve) => setTimeout(() => resolve(false), 4000));
  return { stale: !(await Promise.race([sync, timeout])) };
}

/**
 * A SharedFund's activity is open to any signed-in user, so outsiders can check it before donating
 * (05-app.md SC-03, tier 2). Old funds stay members-only, as before.
 */
async function historyAccess(request: FastifyRequest, rawAddress: unknown) {
  const fund = addressOf(rawAddress);
  const known = await db.query<{ fund_kind: string | null }>(
    "SELECT fund_kind FROM drafts WHERE fund_address = $1",
    [fund.toLowerCase()],
  );
  if (known.rows[0]?.fund_kind === "shared") {
    await requireAddress(request);
    return fund;
  }
  return (await requireFundMember(request, rawAddress)).fund;
}

export function registerHistoryRoutes(app: FastifyInstance) {
  app.get<{ Params: { address: string }; Querystring: { before?: string } }>(
    "/funds/:address/history",
    async (request) => {
      const before = request.query.before;
      if (
        before !== undefined &&
        (typeof before !== "string" ||
          before.length > 32 ||
          !/^(0|[1-9]\d*):(0|[1-9]\d*)$/.test(before))
      )
        throw new ClientError("Invalid activity cursor");
      const [beforeBlock, beforeIndex] = before?.split(":") ?? [];
      if (
        beforeBlock !== undefined &&
        beforeIndex !== undefined &&
        (BigInt(beforeBlock) > 9_223_372_036_854_775_807n || BigInt(beforeIndex) > 2_147_483_647n)
      )
        throw new ClientError("Invalid activity cursor");
      const fund = await historyAccess(request, request.params.address);
      const address = fund.toLowerCase();
      // Serve fresh data when the node answers quickly; fall back to what is indexed otherwise.
      const { stale } = await refreshFund(app, address);
      const [events, cursor] = await Promise.all([
        db.query(
          `SELECT block_number, block_time, transaction_hash, log_index, event_name, args
         FROM fund_events WHERE fund_address = $1
         ${before ? "AND (block_number, log_index) < ($2::bigint, $3::integer)" : ""}
         ORDER BY block_number DESC, log_index DESC LIMIT 201`,
          before ? [address, beforeBlock, beforeIndex] : [address],
        ),
        db.query("SELECT last_block FROM fund_event_cursor WHERE fund_address = $1", [address]),
      ]);
      const page = events.rows.slice(0, 200);
      const last = page.at(-1) as { block_number: string; log_index: number } | undefined;
      return {
        events: page,
        nextCursor:
          events.rows.length > 200 && last ? `${last.block_number}:${last.log_index}` : null,
        syncedToBlock: cursor.rows[0]?.last_block ?? null,
        stale,
      };
    },
  );
}
