import type { Address, Hex, PublicClient } from "viem";
import { fundAbi, fundEventAbi } from "./abi.js";
import { MAX_MEMBERS, minThreshold } from "./format.js";

/**
 * Independent verification of a fund. Everything here is derived from a plain JSON-RPC node: the
 * function replays the fund's event log from its first block and compares the result with what
 * the contract reports now. It never talks to the DFund backend, so it cannot be fooled by it.
 */

type Position = { blockNumber: bigint; logIndex: number; transactionHash: Hex };
export type FundEvent = Position &
  (
    | { name: "Contribution"; member: Address; amount: bigint }
    | {
        name: "ProposalCreated";
        id: bigint;
        proposer: Address;
        recipient: Address;
        amount: bigint;
        kind: number;
      }
    | { name: "VoteCast"; id: bigint; member: Address; approve: boolean }
    | {
        name: "ProposalExecuted";
        id: bigint;
        executor: Address;
        recipient: Address;
        amount: bigint;
      }
    | { name: "MemberAdded"; member: Address }
    | { name: "MemberRemoved"; member: Address; refund: bigint; voluntary: boolean }
    | { name: "ThresholdChanged"; threshold: bigint }
  );

export type FundSnapshot = {
  members: readonly Address[];
  threshold: bigint;
  balance: bigint;
  totalContributions: bigint;
  contributions: ReadonlyMap<string, bigint>;
  proposals: readonly {
    approvals: number;
    rejections: number;
    executed: boolean;
    kind: number;
  }[];
};

export type AuditCheck = { id: string; label: string; ok: boolean; detail: string };

const lower = (value: string) => value.toLowerCase();
const order = (a: Position, b: Position) =>
  a.blockNumber === b.blockNumber
    ? a.logIndex - b.logIndex
    : a.blockNumber < b.blockNumber
      ? -1
      : 1;

/** Pure comparison of the contract's current state with the state its event log implies. */
export function checkFund(snapshot: FundSnapshot, unsorted: readonly FundEvent[]): AuditCheck[] {
  const events = [...unsorted].sort(order);
  const checks: AuditCheck[] = [];
  const add = (id: string, label: string, ok: boolean, detail: string) =>
    checks.push({ id, label, ok, detail });

  // 1. Who was a member when? Undo the membership events from the present to get the founders.
  const roster = new Set(snapshot.members.map(lower));
  for (const event of [...events].reverse()) {
    if (event.name === "MemberAdded") roster.delete(lower(event.member));
    if (event.name === "MemberRemoved") roster.add(lower(event.member));
  }

  // 2. Replay forward and check every action was taken by a member of that moment.
  const members = new Set(roster);
  const contributed = new Map<string, bigint>();
  const created = new Map<string, { kind: number; size: number; amount: bigint }>();
  const approvalsSeen = new Map<string, number>();
  const rejectionsSeen = new Map<string, number>();
  const executions = new Map<string, number>();
  const seenVote = new Set<string>();
  let contributedTotal = 0n;
  let spent = 0n;
  let refunded = 0n;
  let lastThreshold: bigint | null = null;
  let outsider = "";
  let weakExecution = "";
  let doubleVote = "";
  const requireMember = (who: Address, what: string) => {
    if (!outsider && !members.has(lower(who))) outsider = `${what} bởi ${who}`;
  };
  for (const event of events) {
    switch (event.name) {
      case "Contribution":
        requireMember(event.member, "góp tiền");
        contributed.set(
          lower(event.member),
          (contributed.get(lower(event.member)) ?? 0n) + event.amount,
        );
        contributedTotal += event.amount;
        break;
      case "ProposalCreated":
        requireMember(event.proposer, `đề xuất #${event.id}`);
        created.set(event.id.toString(), {
          kind: event.kind,
          size: members.size,
          amount: event.amount,
        });
        break;
      case "VoteCast": {
        requireMember(event.member, `bỏ phiếu #${event.id}`);
        const key = `${event.id}:${lower(event.member)}`;
        if (!doubleVote && seenVote.has(key))
          doubleVote = `${event.member} bỏ phiếu hai lần cho #${event.id}`;
        seenVote.add(key);
        const tally = event.approve ? approvalsSeen : rejectionsSeen;
        tally.set(event.id.toString(), (tally.get(event.id.toString()) ?? 0) + 1);
        break;
      }
      case "ProposalExecuted": {
        requireMember(event.executor, `thực thi #${event.id}`);
        const key = event.id.toString();
        executions.set(key, (executions.get(key) ?? 0) + 1);
        const origin = created.get(key);
        if (origin?.kind === 0) spent += event.amount;
        const approvals = approvalsSeen.get(key) ?? 0;
        if (!weakExecution && origin && approvals <= Math.floor(origin.size / 2))
          weakExecution = `#${event.id} chỉ có ${approvals} phiếu đồng ý trên ${origin.size} thành viên`;
        break;
      }
      case "MemberAdded":
        members.add(lower(event.member));
        break;
      case "MemberRemoved":
        members.delete(lower(event.member));
        contributedTotal -= contributed.get(lower(event.member)) ?? 0n;
        contributed.delete(lower(event.member));
        refunded += event.refund;
        break;
      case "ThresholdChanged":
        lastThreshold = event.threshold;
        break;
    }
  }

  add(
    "actors",
    "Chỉ thành viên mới góp tiền, đề xuất, bỏ phiếu và thực thi",
    !outsider,
    outsider
      ? `Vi phạm: ${outsider}`
      : `Đã kiểm ${events.length} sự kiện theo đúng thứ tự thời gian`,
  );
  add(
    "one-vote",
    "Mỗi thành viên chỉ một phiếu cho mỗi đề xuất",
    !doubleVote,
    doubleVote || "Không có phiếu trùng",
  );

  // 3. Money: what came in, what went out.
  let gross = 0n;
  for (const event of events) if (event.name === "Contribution") gross += event.amount;
  const balanceExpected = gross - spent - refunded;
  add(
    "balance",
    "Số dư quỹ = tổng đã góp − tổng đã chi − tổng đã hoàn cho người rời quỹ",
    snapshot.balance >= balanceExpected,
    snapshot.balance === balanceExpected
      ? "Khớp tuyệt đối"
      : snapshot.balance > balanceExpected
        ? `Dư ${snapshot.balance - balanceExpected} đơn vị nhỏ nhất do có token được chuyển thẳng vào quỹ`
        : `Thiếu ${balanceExpected - snapshot.balance} đơn vị nhỏ nhất: tiền đã rời quỹ ngoài các sự kiện`,
  );

  let contributionMismatch = "";
  for (const member of snapshot.members) {
    const onChain = snapshot.contributions.get(lower(member)) ?? 0n;
    const fromEvents = contributed.get(lower(member)) ?? 0n;
    if (!contributionMismatch && onChain !== fromEvents)
      contributionMismatch = `${member}: contract ghi ${onChain}, sự kiện cho ${fromEvents}`;
  }
  add(
    "contributions",
    "Số tiền mỗi thành viên đã góp khớp với các sự kiện Contribution",
    !contributionMismatch && snapshot.totalContributions === contributedTotal,
    contributionMismatch ||
      (snapshot.totalContributions === contributedTotal
        ? "Khớp, gồm cả tổng số tiền đã góp"
        : `Tổng góp: contract ${snapshot.totalContributions}, sự kiện ${contributedTotal}`),
  );

  // 4. Proposals.
  let tallyMismatch = "";
  let executedMismatch = "";
  snapshot.proposals.forEach((proposal, id) => {
    const key = String(id);
    const approvals = approvalsSeen.get(key) ?? 0;
    const rejections = rejectionsSeen.get(key) ?? 0;
    if (!tallyMismatch && (approvals !== proposal.approvals || rejections !== proposal.rejections))
      tallyMismatch = `#${id}: contract ${proposal.approvals}/${proposal.rejections}, sự kiện ${approvals}/${rejections}`;
    const times = executions.get(key) ?? 0;
    if (!executedMismatch && (times > 1 || (times === 1) !== proposal.executed))
      executedMismatch = `#${id}: thực thi ${times} lần trong sự kiện, cờ trên contract là ${proposal.executed}`;
  });
  add(
    "proposals",
    "Có đủ sự kiện tạo cho mọi đề xuất",
    created.size === snapshot.proposals.length,
    created.size === snapshot.proposals.length
      ? `${created.size} đề xuất`
      : `Contract có ${snapshot.proposals.length}, sự kiện có ${created.size}`,
  );
  add(
    "tally",
    "Số phiếu đồng ý và từ chối khớp với các sự kiện VoteCast",
    !tallyMismatch,
    tallyMismatch || "Khớp cho mọi đề xuất",
  );
  add(
    "executed-once",
    "Mỗi đề xuất được thực thi tối đa một lần",
    !executedMismatch,
    executedMismatch || "Không có khoản nào thực thi hai lần",
  );
  add(
    "majority-exec",
    "Mọi đề xuất đã thực thi đều đủ đa số phiếu đồng ý",
    !weakExecution,
    weakExecution || "Đủ đa số theo số thành viên lúc tạo đề xuất",
  );

  // 5. Rules.
  const memberList = snapshot.members.map(lower);
  const rosterOk =
    memberList.length === new Set(memberList).size &&
    memberList.length >= 2 &&
    memberList.length <= MAX_MEMBERS;
  add(
    "roster",
    `Quỹ có 2–${MAX_MEMBERS} thành viên khác nhau`,
    rosterOk,
    `${memberList.length} thành viên`,
  );
  add(
    "threshold",
    "Ngưỡng duyệt luôn là đa số của số thành viên hiện tại",
    snapshot.threshold >= BigInt(minThreshold(memberList.length)) &&
      snapshot.threshold <= BigInt(memberList.length),
    `${snapshot.threshold} / ${memberList.length}`,
  );
  add(
    "threshold-log",
    "Ngưỡng hiện tại khớp với sự kiện ThresholdChanged gần nhất",
    lastThreshold === null || lastThreshold === snapshot.threshold,
    lastThreshold === null ? "Ngưỡng chưa từng đổi" : `Sự kiện gần nhất ghi ${lastThreshold}`,
  );
  return checks;
}

export type AuditReport = {
  fund: Address;
  name: string;
  token: Address;
  codeSize: number;
  threshold: bigint;
  epoch: number;
  votingDuration: bigint;
  balance: bigint;
  totalContributions: bigint;
  members: { address: Address; contributed: bigint; share: bigint }[];
  proposals: {
    id: bigint;
    proposer: Address;
    recipient: Address;
    amount: bigint;
    kind: number;
    state: number;
    approvals: number;
    rejections: number;
    deadline: bigint;
    description: string;
  }[];
  events: FundEvent[];
  fromBlock: bigint;
  toBlock: bigint;
  checks: AuditCheck[];
};

async function firstBlockWithCode(client: PublicClient, fund: Address, latest: bigint) {
  try {
    let low = 0n;
    let high = latest;
    while (low < high) {
      const middle = (low + high) / 2n;
      const code = await client.getCode({ address: fund, blockNumber: middle });
      if (code && code !== "0x") high = middle;
      else low = middle + 1n;
    }
    return low;
  } catch {
    // A node that has pruned old state cannot answer; scan from genesis instead.
    return 0n;
  }
}

/** Reads the fund and its whole event log from `client` and verifies one against the other. */
export async function auditFund(
  client: PublicClient,
  fund: Address,
  options: { fromBlock?: bigint; chunk?: bigint; onProgress?: (message: string) => void } = {},
): Promise<AuditReport> {
  const say = options.onProgress ?? (() => undefined);
  const read = <T extends string>(functionName: T, args?: readonly unknown[]) =>
    client.readContract({
      address: fund,
      abi: fundAbi,
      functionName: functionName as never,
      args: args as never,
    }) as Promise<never>;

  say("Đọc trạng thái hiện tại của contract…");
  const code = await client.getCode({ address: fund });
  if (!code || code === "0x")
    throw new Error("Không có contract nào ở địa chỉ này trên mạng đang kết nối");
  const latest = await client.getBlockNumber({ cacheTime: 0 });
  const [name, token, threshold, epoch, votingDuration, members, totalContributions, count] =
    (await Promise.all([
      read("name"),
      read("token"),
      read("threshold"),
      read("epoch"),
      read("votingDuration"),
      read("members"),
      read("totalContributions"),
      read("proposalCount"),
    ])) as [string, Address, bigint, number, bigint, Address[], bigint, bigint];
  const balance = (await client.readContract({
    address: token,
    abi: [
      {
        type: "function",
        name: "balanceOf",
        stateMutability: "view",
        inputs: [{ type: "address" }],
        outputs: [{ type: "uint256" }],
      },
    ] as const,
    functionName: "balanceOf",
    args: [fund],
  })) as bigint;

  const perMember = await Promise.all(
    members.map(async (member) => ({
      address: member,
      contributed: (await read("contributions", [member])) as bigint,
      share: (await read("shareOf", [member])) as bigint,
    })),
  );
  const proposals: AuditReport["proposals"] = [];
  const ids = Array.from({ length: Number(count) }, (_, index) => BigInt(index));
  for (let start = 0; start < ids.length; start += 40) {
    const batch = ids.slice(start, start + 40);
    const rows = await Promise.all(
      batch.map(async (id) => {
        const [proposal, state] = (await Promise.all([
          read("getProposal", [id]),
          read("state", [id]),
        ])) as [
          {
            proposer: Address;
            recipient: Address;
            amount: bigint;
            deadline: bigint;
            approvals: number;
            rejections: number;
            executed: boolean;
            kind: number;
            description: string;
          },
          number,
        ];
        return { id, proposal, state: Number(state) };
      }),
    );
    for (const { id, proposal, state } of rows)
      proposals.push({
        id,
        proposer: proposal.proposer,
        recipient: proposal.recipient,
        amount: proposal.amount,
        kind: proposal.kind,
        state,
        approvals: proposal.approvals,
        rejections: proposal.rejections,
        deadline: proposal.deadline,
        description: proposal.description,
      });
  }

  say("Tìm block đầu tiên của contract…");
  const fromBlock = options.fromBlock ?? (await firstBlockWithCode(client, fund, latest));
  const chunk = options.chunk ?? 5_000n;
  const events: FundEvent[] = [];
  for (let start = fromBlock; start <= latest; start += chunk) {
    const end = start + chunk - 1n > latest ? latest : start + chunk - 1n;
    say(`Đọc sự kiện từ block ${start} đến ${end}…`);
    const logs = await client.getLogs({
      address: fund,
      events: fundEventAbi,
      fromBlock: start,
      toBlock: end,
    });
    for (const log of logs) {
      const position = {
        blockNumber: log.blockNumber,
        logIndex: log.logIndex,
        transactionHash: log.transactionHash,
      };
      const a = log.args as Record<string, unknown>;
      switch (log.eventName) {
        case "Contribution":
          events.push({
            ...position,
            name: "Contribution",
            member: a.member as Address,
            amount: a.amount as bigint,
          });
          break;
        case "ProposalCreated":
          events.push({
            ...position,
            name: "ProposalCreated",
            id: a.id as bigint,
            proposer: a.proposer as Address,
            recipient: a.recipient as Address,
            amount: a.amount as bigint,
            kind: Number(a.kind),
          });
          break;
        case "VoteCast":
          events.push({
            ...position,
            name: "VoteCast",
            id: a.id as bigint,
            member: a.member as Address,
            approve: a.approve as boolean,
          });
          break;
        case "ProposalExecuted":
          events.push({
            ...position,
            name: "ProposalExecuted",
            id: a.id as bigint,
            executor: a.executor as Address,
            recipient: a.recipient as Address,
            amount: a.amount as bigint,
          });
          break;
        case "MemberAdded":
          events.push({ ...position, name: "MemberAdded", member: a.member as Address });
          break;
        case "MemberRemoved":
          events.push({
            ...position,
            name: "MemberRemoved",
            member: a.member as Address,
            refund: a.refund as bigint,
            voluntary: a.voluntary as boolean,
          });
          break;
        case "ThresholdChanged":
          events.push({ ...position, name: "ThresholdChanged", threshold: a.threshold as bigint });
          break;
      }
    }
  }

  const snapshot: FundSnapshot = {
    members,
    threshold,
    balance,
    totalContributions,
    contributions: new Map(perMember.map((item) => [lower(item.address), item.contributed])),
    proposals: proposals.map((item) => ({
      approvals: item.approvals,
      rejections: item.rejections,
      executed: item.state === 4,
      kind: item.kind,
    })),
  };
  return {
    fund,
    name,
    token,
    codeSize: (code.length - 2) / 2,
    threshold,
    epoch: Number(epoch),
    votingDuration,
    balance,
    totalContributions,
    members: perMember,
    proposals,
    events: events.sort(order),
    fromBlock,
    toBlock: latest,
    checks: checkFund(snapshot, events),
  };
}
