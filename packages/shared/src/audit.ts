import type { Address, Hex, PublicClient } from "viem";
import { fundAbi, fundEventAbi } from "./abi.js";
import { MAX_MEMBERS, minThreshold, samePolicy, type FundPolicy } from "./format.js";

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
        /** Block time, filled in by `auditFund` so the timelock can be checked. */
        timestamp?: bigint;
      }
    | {
        name: "ProposalQueued";
        id: bigint;
        member: Address;
        required: bigint;
        executableAt: bigint;
      }
    | { name: "VetoCast"; id: bigint; member: Address; vetoes: bigint }
    | { name: "ProposalCancelled"; id: bigint; proposer: Address }
    | { name: "PolicyChanged"; policy: FundPolicy }
    | { name: "MemberReplaced"; oldMember: Address; newMember: Address }
    | { name: "EvidenceAttached"; id: bigint; member: Address; digest: Hex; label: string }
    | { name: "MemberAdded"; member: Address }
    | { name: "MemberRemoved"; member: Address; refund: bigint; voluntary: boolean }
    | { name: "ThresholdChanged"; threshold: bigint }
  );

export type FundSnapshot = {
  members: readonly Address[];
  threshold: bigint;
  policy?: FundPolicy;
  balance: bigint;
  totalContributions: bigint;
  contributions: ReadonlyMap<string, bigint>;
  proposals: readonly {
    approvals: number;
    rejections: number;
    executed: boolean;
    kind: number;
    cancelled?: boolean;
    vetoes?: number;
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
    if (event.name === "MemberReplaced") {
      roster.delete(lower(event.newMember));
      roster.add(lower(event.oldMember));
    }
  }

  // 2. Replay forward and check every action was taken by a member of that moment.
  const members = new Set(roster);
  const contributed = new Map<string, bigint>();
  const created = new Map<
    string,
    {
      kind: number;
      size: number;
      amount: bigint;
      recipient: Address;
      policy: FundPolicy | null;
    }
  >();
  const vetoers = new Map<string, Set<string>>();
  let evidenceViolation = "";
  let evidenceCount = 0;
  let recoveryViolation = "";
  const queued = new Map<string, { required: bigint; executableAt: bigint; approvals: number }>();
  const vetoesSeen = new Map<string, number>();
  const seenVeto = new Set<string>();
  const cancelled = new Set<string>();
  let policy: FundPolicy | null = null;
  let queueViolation = "";
  let vetoViolation = "";
  let cancelViolation = "";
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
          recipient: event.recipient,
          policy,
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
      case "ProposalQueued": {
        requireMember(event.member, `xếp hàng #${event.id}`);
        const key = event.id.toString();
        const approvals = approvalsSeen.get(key) ?? 0;
        if (
          !queueViolation &&
          (BigInt(approvals) < event.required ||
            event.required <= BigInt(Math.floor(members.size / 2)))
        )
          queueViolation = `#${event.id} xếp hàng với ${approvals} phiếu, yêu cầu ${event.required} trên ${members.size} thành viên`;
        queued.set(key, { required: event.required, executableAt: event.executableAt, approvals });
        break;
      }
      case "VetoCast": {
        requireMember(event.member, `phủ quyết #${event.id}`);
        const key = event.id.toString();
        const who = `${key}:${lower(event.member)}`;
        if (!vetoViolation && seenVeto.has(who))
          vetoViolation = `${event.member} phủ quyết hai lần cho #${event.id}`;
        seenVeto.add(who);
        vetoers.set(key, (vetoers.get(key) ?? new Set()).add(lower(event.member)));
        vetoesSeen.set(key, (vetoesSeen.get(key) ?? 0) + 1);
        break;
      }
      case "ProposalCancelled":
        requireMember(event.proposer, `hủy #${event.id}`);
        cancelled.add(event.id.toString());
        break;
      case "PolicyChanged":
        policy = event.policy;
        break;
      case "EvidenceAttached":
        requireMember(event.member, `đính kèm chứng từ cho #${event.id}`);
        if (!evidenceViolation && !created.has(event.id.toString()))
          evidenceViolation = `chứng từ cho đề xuất #${event.id} chưa từng được tạo`;
        ++evidenceCount;
        break;
      case "MemberReplaced": {
        const from = lower(event.oldMember);
        const to = lower(event.newMember);
        if (!members.has(from) || members.has(to))
          requireMember(event.oldMember, `thay ví ${event.oldMember}`);
        members.delete(from);
        members.add(to);
        const moved = contributed.get(from) ?? 0n;
        contributed.delete(from);
        contributed.set(to, moved);
        break;
      }
      case "ProposalExecuted": {
        const key = event.id.toString();
        const origin = created.get(key);
        // Removing or replacing a member is logged before the execution itself, so the executor may be
        // the very member who just left the roster by approving and executing their own removal.
        const selfChange =
          (origin?.kind === 2 || origin?.kind === 5) &&
          lower(origin.recipient) === lower(event.executor);
        if (!selfChange) requireMember(event.executor, `thực thi #${event.id}`);
        executions.set(key, (executions.get(key) ?? 0) + 1);
        if (!cancelViolation && cancelled.has(key))
          cancelViolation = `#${event.id} đã bị hủy nhưng vẫn được thực thi`;
        // Rules cannot change while a proposal is open, so judge it by the rules it was created under. A
        // policy proposal emits PolicyChanged just before its own ProposalExecuted.
        const rules = created.get(key)?.policy ?? policy;
        if (origin?.kind === 5) {
          // A member replacement needs every other member, waits at least the recovery delay, and the
          // member being replaced can stop it alone.
          const approvalsNeeded = origin.size - 1;
          const wait = queued.get(key);
          if (!recoveryViolation && (approvalsSeen.get(key) ?? 0) < approvalsNeeded)
            recoveryViolation = `#${event.id} thay ví với ${approvalsSeen.get(key) ?? 0} phiếu, cần ${approvalsNeeded}`;
          if (!recoveryViolation && !wait)
            recoveryViolation = `#${event.id} thay ví mà không qua hàng chờ`;
          if (!recoveryViolation && vetoers.get(key)?.has(lower(origin.recipient)))
            recoveryViolation = `#${event.id} thay ví dù chủ ví đã phủ quyết`;
        }
        if (rules && rules.timelock > 0) {
          const wait = queued.get(key);
          if (!queueViolation && !wait)
            queueViolation = `#${event.id} thực thi mà không qua hàng chờ dù quỹ có thời gian chờ`;
          else if (
            !queueViolation &&
            wait &&
            event.timestamp !== undefined &&
            event.timestamp < wait.executableAt
          )
            queueViolation = `#${event.id} thực thi sớm ${wait.executableAt - event.timestamp} giây so với hạn chờ`;
        }
        if (!vetoViolation && rules && rules.vetoThreshold > 0) {
          const vetoes = vetoesSeen.get(key) ?? 0;
          if (vetoes >= Math.min(rules.vetoThreshold, members.size))
            vetoViolation = `#${event.id} thực thi dù đã có ${vetoes} phiếu phủ quyết`;
        }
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

  add(
    "queue",
    "Khoản chờ được xếp hàng đủ phiếu, và chỉ thực thi sau thời gian chờ",
    !queueViolation,
    queueViolation ||
      (queued.size
        ? `${queued.size} đề xuất đã qua hàng chờ`
        : "Quỹ chưa có đề xuất nào qua hàng chờ"),
  );
  add(
    "veto",
    "Không đề xuất nào thực thi khi đã đủ phiếu phủ quyết, và không ai phủ quyết hai lần",
    !vetoViolation,
    vetoViolation || "Không vi phạm",
  );
  add(
    "recovery",
    "Thay ví thành viên cần mọi thành viên còn lại, phải chờ, và chủ ví phủ quyết được",
    !recoveryViolation,
    recoveryViolation || "Không vi phạm",
  );
  add(
    "evidence",
    "Chứng từ chỉ do thành viên đính kèm vào đề xuất có thật",
    !evidenceViolation,
    evidenceViolation || `${evidenceCount} chứng từ được neo trên chuỗi`,
  );
  add(
    "cancel",
    "Đề xuất đã bị người đề xuất hủy thì không bao giờ được thực thi",
    !cancelViolation,
    cancelViolation || `${cancelled.size} đề xuất đã hủy, không cái nào được thực thi`,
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
    "policy-log",
    "Chính sách duyệt chi hiện tại khớp với sự kiện PolicyChanged gần nhất",
    !snapshot.policy || policy === null || samePolicy(policy, snapshot.policy),
    policy === null || !snapshot.policy
      ? "Không có sự kiện chính sách"
      : samePolicy(policy, snapshot.policy)
        ? "Khớp"
        : "Contract và sự kiện ghi chính sách khác nhau",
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
  policy: FundPolicy;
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
    executableAt: bigint;
    vetoes: number;
    required: bigint;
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
  const [
    name,
    token,
    threshold,
    epoch,
    votingDuration,
    members,
    totalContributions,
    count,
    rawPolicy,
  ] = (await Promise.all([
    read("name"),
    read("token"),
    read("threshold"),
    read("epoch"),
    read("votingDuration"),
    read("members"),
    read("totalContributions"),
    read("proposalCount"),
    read("policy"),
  ])) as [
    string,
    Address,
    bigint,
    number,
    bigint,
    Address[],
    bigint,
    bigint,
    readonly [number, number, number, number],
  ];
  const policy: FundPolicy = {
    largeSpendBps: Number(rawPolicy[0]),
    largeThreshold: Number(rawPolicy[1]),
    timelock: Number(rawPolicy[2]),
    vetoThreshold: Number(rawPolicy[3]),
  };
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
        const [proposal, state, required] = (await Promise.all([
          read("getProposal", [id]),
          read("state", [id]),
          read("requiredApprovals", [id]),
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
            executableAt: bigint;
            vetoes: number;
            cancelled: boolean;
            description: string;
          },
          number,
          bigint,
        ];
        return { id, proposal, state: Number(state), required };
      }),
    );
    for (const { id, proposal, state, required } of rows)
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
        executableAt: proposal.executableAt,
        vetoes: Number(proposal.vetoes),
        required,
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
        case "ProposalQueued":
          events.push({
            ...position,
            name: "ProposalQueued",
            id: a.id as bigint,
            member: a.member as Address,
            required: a.required as bigint,
            executableAt: BigInt(a.executableAt as bigint),
          });
          break;
        case "VetoCast":
          events.push({
            ...position,
            name: "VetoCast",
            id: a.id as bigint,
            member: a.member as Address,
            vetoes: a.vetoes as bigint,
          });
          break;
        case "ProposalCancelled":
          events.push({
            ...position,
            name: "ProposalCancelled",
            id: a.id as bigint,
            proposer: a.proposer as Address,
          });
          break;
        case "MemberReplaced":
          events.push({
            ...position,
            name: "MemberReplaced",
            oldMember: a.oldMember as Address,
            newMember: a.newMember as Address,
          });
          break;
        case "EvidenceAttached":
          events.push({
            ...position,
            name: "EvidenceAttached",
            id: a.id as bigint,
            member: a.member as Address,
            digest: a.digest as Hex,
            label: a.label as string,
          });
          break;
        case "PolicyChanged":
          events.push({
            ...position,
            name: "PolicyChanged",
            policy: {
              largeSpendBps: Number(a.largeSpendBps),
              largeThreshold: Number(a.largeThreshold),
              timelock: Number(a.timelock),
              vetoThreshold: Number(a.vetoThreshold),
            },
          });
          break;
      }
    }
  }

  // The timelock is judged against the chain's clock, so execution events need their block time.
  const blockTimes = new Map<bigint, bigint>();
  for (const event of events) {
    if (event.name !== "ProposalExecuted") continue;
    let time = blockTimes.get(event.blockNumber);
    if (time === undefined) {
      time = (await client.getBlock({ blockNumber: event.blockNumber })).timestamp;
      blockTimes.set(event.blockNumber, time);
    }
    event.timestamp = time;
  }

  const snapshot: FundSnapshot = {
    members,
    threshold,
    policy,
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
    policy,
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
