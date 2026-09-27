import type { FastifyInstance } from "fastify";
import { decodeEventLog, getAddress, parseAbi, type Hex } from "viem";
import { publicClient } from "./chain.js";
import { db, transaction } from "./db.js";
import { requireAddress } from "./helpers.js";

const eventAbi = parseAbi([
  "event Contribution(address indexed member,uint256 amount)",
  "event ProposalCreated(uint256 indexed id,address indexed proposer,address indexed recipient,uint256 amount,uint64 deadline,string description)",
  "event VoteCast(uint256 indexed id,address indexed member,bool approve)",
  "event ProposalExecuted(uint256 indexed id,address indexed executor,address indexed recipient,uint256 amount)",
]);
const encodeArgs = (value: unknown) =>
  JSON.stringify(value, (_key, item: unknown) =>
    typeof item === "bigint" ? item.toString() : item,
  );

async function syncFund(fund: { fund_address: string; transaction_hash: string }) {
  const address = getAddress(fund.fund_address);
  const deployment = await publicClient.getTransactionReceipt({
    hash: fund.transaction_hash as Hex,
  });
  const latest = await publicClient.getBlockNumber();
  const cursor = await db.query<{ last_block: string }>(
    "SELECT last_block FROM fund_event_cursor WHERE fund_address = $1",
    [address.toLowerCase()],
  );
  const previous = cursor.rows[0] ? BigInt(cursor.rows[0].last_block) : deployment.blockNumber - 1n;
  let start = previous > 12n ? previous - 12n : deployment.blockNumber;
  if (start < deployment.blockNumber) start = deployment.blockNumber;
  for (let from = start; from <= latest; from += 1000n) {
    const to = from + 999n > latest ? latest : from + 999n;
    const logs = await publicClient.getLogs({ address, fromBlock: from, toBlock: to });
    await transaction(async (client) => {
      await client.query(
        "DELETE FROM fund_events WHERE fund_address = $1 AND block_number BETWEEN $2 AND $3",
        [address.toLowerCase(), from.toString(), to.toString()],
      );
      for (const log of logs) {
        if (!log.topics.length) continue;
        let event;
        try {
          event = decodeEventLog({
            abi: eventAbi,
            data: log.data,
            topics: [...log.topics] as [Hex, ...Hex[]],
          });
        } catch {
          continue;
        }
        await client.query(
          "INSERT INTO fund_events(fund_address, block_number, block_hash, transaction_hash, log_index, event_name, args) VALUES($1,$2,$3,$4,$5,$6,$7)",
          [
            address.toLowerCase(),
            log.blockNumber.toString(),
            log.blockHash,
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
}

export async function syncAllFunds(app: FastifyInstance) {
  const result = await db.query<{ fund_address: string; transaction_hash: string }>(
    "SELECT fund_address, transaction_hash FROM drafts WHERE fund_address IS NOT NULL AND transaction_hash IS NOT NULL",
  );
  for (const fund of result.rows) {
    try {
      await syncFund(fund);
    } catch (error) {
      app.log.error({ error, fund: fund.fund_address }, "Fund event sync failed");
    }
  }
}

export function registerHistoryRoutes(app: FastifyInstance) {
  app.get<{ Params: { address: string } }>("/funds/:address/history", async (request) => {
    const user = await requireAddress(request);
    const address = getAddress(request.params.address).toLowerCase();
    const membership = await db.query(
      "SELECT 1 FROM drafts d JOIN draft_members m ON m.draft_id = d.id WHERE d.fund_address = $1 AND m.address = $2",
      [address, user.toLowerCase()],
    );
    if (!membership.rows.length) throw new Error("Không thuộc quỹ này");
    const [events, cursor] = await Promise.all([
      db.query(
        "SELECT block_number, transaction_hash, log_index, event_name, args FROM fund_events WHERE fund_address = $1 ORDER BY block_number DESC, log_index DESC LIMIT 200",
        [address],
      ),
      db.query("SELECT last_block FROM fund_event_cursor WHERE fund_address = $1", [address]),
    ]);
    return { events: events.rows, syncedToBlock: cursor.rows[0]?.last_block ?? null };
  });
}
