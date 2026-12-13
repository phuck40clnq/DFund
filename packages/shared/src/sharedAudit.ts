import { decodeFunctionData, parseAbiItem, type Address, type Hex, type PublicClient } from "viem";
import { tokenAbi } from "./abi.js";
import { firstBlockWithCode, type AuditCheck } from "./audit.js";
import {
  MAX_MEMBERS,
  MAX_TIMELOCK,
  MIN_TIMELOCK,
  RECOVERY_DELAY,
  counted,
  minThreshold,
  samePolicy,
  unpackPolicy,
  type FundPolicy,
} from "./format.js";
import { sharedFactoryAbi, sharedFundAbi, sharedFundEventAbi } from "./sharedFund.js";

/**
 * Independent verification of a `SharedFund` (plan-1112 B6, R-75) against the invariants of
 * `main:docs/onchain/34`. It replays the fund's events and the token transfers in and out of it, using
 * only a JSON-RPC node, and compares the result with what the contract reports now. Never the DFund server.
 */

const KIND = {
  Spend: 0,
  AddMember: 1,
  RemoveMember: 2,
  SetThreshold: 3,
  SetPolicy: 4,
  Replace: 5,
  Dissolve: 6,
};
const EXECUTION_WINDOW = 7n * 86400n;
const BPS = 10_000n;
const INITIAL_SHARES_PER_UNIT = 1_000_000n;
const MAX_SHARES_PER_UNIT = 1_000_000_000_000n;

type Position = {
  blockNumber: bigint;
  logIndex: number;
  transactionHash: Hex;
  /** Block time; filled in by `auditSharedFund`. Time checks are skipped for events without it. */
  timestamp?: bigint;
};
export type SharedFundEvent = Position &
  (
    | { name: "Contributed"; member: Address; amount: bigint; shares: bigint }
    | { name: "SharesReset"; previousTotalShares: bigint; previousMemberCapital: bigint }
    | { name: "Donated"; donor: Address; amount: bigint }
    | {
        name: "MemberExited";
        member: Address;
        reason: number;
        sharesBurned: bigint;
        payout: bigint;
      }
    | {
        name: "ProposalCreated";
        id: bigint;
        proposer: Address;
        recipient: Address;
        amount: bigint;
        deadline: bigint;
        kind: number;
        description: string;
      }
    | { name: "VoteCast"; id: bigint; member: Address; approve: boolean }
    | { name: "ProposalApproved"; id: bigint; executableAt: bigint; executionDeadline: bigint }
    | { name: "ProposalRejected"; id: bigint }
    | { name: "VetoCast"; id: bigint; member: Address; vetoes: bigint }
    | { name: "ProposalVetoed"; id: bigint }
    | { name: "ProposalCancelled"; id: bigint; proposer: Address }
    | {
        name: "ProposalExecuted";
        id: bigint;
        executor: Address;
        recipient: Address;
        amount: bigint;
      }
    | { name: "MemberAdded"; member: Address }
    | { name: "MemberReplaced"; oldMember: Address; newMember: Address }
    | { name: "ThresholdChanged"; threshold: bigint }
    | { name: "PolicyChanged"; policy: FundPolicy }
    | { name: "EvidenceAttached"; id: bigint; member: Address; digest: Hex; label: string }
    | { name: "EpochAdvanced"; epoch: number }
    | {
        name: "FundClosed";
        proposalId: bigint;
        balance: bigint;
        memberCapital: bigint;
        commonPoolRecipient: Address;
        commonPoolPaid: bigint;
      }
    /** ERC-20 `Transfer` into the fund. */
    | { name: "TokenIn"; from: Address; amount: bigint }
    /** ERC-20 `Transfer` out of the fund. */
    | { name: "TokenOut"; to: Address; amount: bigint }
  );

/** `getProposal(id)` as the contract reports it now. */
export type SharedProposalRecord = {
  proposer: Address;
  recipient: Address;
  amount: bigint;
  deadline: bigint;
  approvals: number;
  rejections: number;
  executed: boolean;
  kind: number;
  epoch: number;
  executableAt: bigint;
  vetoes: number;
  cancelled: boolean;
  description: string;
  required: number;
  approvedAt: bigint;
  executionDeadline: bigint;
  isVetoed: boolean;
};

export type SharedFundSnapshot = {
  members: readonly Address[];
  threshold: bigint;
  /** Threshold and members passed to `createFund`, read from the deployment transaction when it is one. */
  initialThreshold?: bigint;
  founders?: readonly Address[];
  policy: FundPolicy;
  epoch: number;
  closed: boolean;
  votingDuration: bigint;
  balance: bigint;
  memberCapital: bigint;
  totalShares: bigint;
  totalContributed: bigint;
  totalDonated: bigint;
  totalPaidOut: bigint;
  totalExitPaid: bigint;
  /** By lowercase address: current members and every address seen in the events. */
  sharesOf: ReadonlyMap<string, bigint>;
  contributedBy: ReadonlyMap<string, bigint>;
  proposals: readonly SharedProposalRecord[];
};

const lower = (value: string) => value.toLowerCase();
const order = (a: Position, b: Position) =>
  a.blockNumber === b.blockNumber
    ? a.logIndex - b.logIndex
    : a.blockNumber < b.blockNumber
      ? -1
      : 1;
const maxOf = (a: bigint, b: bigint) => (a > b ? a : b);
const minOf = (a: bigint, b: bigint) => (a < b ? a : b);
const validPolicy = (p: FundPolicy) =>
  p.largeSpendBps <= 10_000 &&
  p.largeThreshold <= MAX_MEMBERS &&
  p.vetoThreshold <= MAX_MEMBERS &&
  (p.largeSpendBps === 0) === (p.largeThreshold === 0) &&
  p.timelock >= MIN_TIMELOCK &&
  p.timelock <= MAX_TIMELOCK;

type Replay = {
  kind: number;
  proposer: string;
  recipient: string;
  amount: bigint;
  deadline: bigint;
  description: string;
  epoch: number;
  createdAt?: bigint;
  size: number;
  /** Approvals the rules required at creation; null when the threshold then is unknown. */
  expectedRequired: number | null;
  approvals: number;
  rejections: number;
  vetoes: number;
  voters: Set<string>;
  vetoers: Set<string>;
  rejected: boolean;
  approvedAt?: bigint;
  executableAt?: bigint;
  executionDeadline?: bigint;
  vetoed: boolean;
  vetoedEvent: boolean;
  cancelled: boolean;
  executions: number;
  paid?: bigint;
};

/** Pure comparison of the contract's current state with the state its event log and token transfers imply. */
export function checkSharedFund(
  snapshot: SharedFundSnapshot,
  unsorted: readonly SharedFundEvent[],
): AuditCheck[] {
  const events = [...unsorted].sort(order);
  const problems = new Map<string, string>();
  const fail = (id: string, message: string) => {
    if (!problems.has(id)) problems.set(id, message);
  };

  // 1. Who founded the fund? Undo the membership events from the present.
  const founders = new Set(snapshot.members.map(lower));
  for (const event of [...events].reverse()) {
    if (event.name === "MemberAdded") founders.delete(lower(event.member));
    else if (event.name === "MemberExited") founders.add(lower(event.member));
    else if (event.name === "MemberReplaced") {
      founders.delete(lower(event.newMember));
      founders.add(lower(event.oldMember));
    }
  }
  if (founders.size < 2 || founders.size > MAX_MEMBERS)
    fail("roster", `The fund started with ${founders.size} members`);
  if (
    snapshot.founders &&
    (snapshot.founders.length !== founders.size ||
      snapshot.founders.some((who) => !founders.has(lower(who))))
  )
    fail(
      "roster",
      "The membership events do not lead back to the members the fund was created with",
    );

  // 2. Replay every event in order, applying the contract's rules.
  const members = new Set(founders);
  const shares = new Map<string, bigint>();
  const contributed = new Map<string, bigint>();
  const proposals = new Map<string, Replay>();
  let threshold: bigint | null = snapshot.initialThreshold ?? null;
  let policy: FundPolicy | null = null;
  let latestThreshold: bigint | null = null;
  let epoch = 0;
  let closed = false;
  let closedBy: string | null = null;
  let balance = 0n;
  let capital = 0n;
  let supply = 0n;
  let capitalPeak = "";
  const totals = { contributed: 0n, donated: 0n, paid: 0n, exits: 0n };
  let direct = 0n;
  let directCount = 0;
  let spendsFromPool = 0;
  let spendsFromCapital = 0;
  const pendingIn: { tx: Hex; from: string; amount: bigint; what: string }[] = [];
  const pendingOut: { tx: Hex; to: string; amount: bigint; what: string }[] = [];
  const changes = new Map<Hex, { changes: number; advances: number }>();
  let last: { tx: Hex; id: bigint; kind: number; recipient: string; amount: bigint } | null = null;
  const sameTx = (event: SharedFundEvent) => last?.tx === event.transactionHash;
  const touch = (event: SharedFundEvent, kind: "changes" | "advances") => {
    const entry = changes.get(event.transactionHash) ?? { changes: 0, advances: 0 };
    entry[kind] += 1;
    changes.set(event.transactionHash, entry);
  };
  const requireMember = (who: Address, what: string) => {
    if (!members.has(lower(who))) fail("actors", `${what} by non-member ${who}`);
  };
  const afterClose = (what: string) => {
    if (closed) fail("closed", `${what} after the fund was dissolved`);
  };
  const exitValue = (units: bigint) =>
    units === supply ? capital : supply === 0n ? 0n : (units * capital) / supply;
  const proposal = (id: bigint, what: string) => {
    const found = proposals.get(id.toString());
    if (!found) fail("proposals", `${what} for proposal #${id}, which was never created`);
    return found;
  };
  // Mirrors `state(id)`: a proposal still open in the current epoch.
  const open = (p: Replay) => !p.cancelled && !p.vetoed && p.executions === 0 && p.epoch === epoch;
  // INV-13 at the end of every transaction: while open, 1 ≤ N and majority(N) ≤ M ≤ N.
  let txOpen: Hex | null = null;
  const majorityHolds = () => {
    if (closed || threshold === null) return;
    const n = BigInt(members.size);
    if (n < 1n || threshold * 2n <= n || threshold > n)
      fail(
        "threshold",
        `${threshold} of ${members.size} is not a strict majority after transaction ${txOpen}`,
      );
  };
  const checkCapital = (event: SharedFundEvent) => {
    if (capital > balance && !capitalPeak)
      capitalPeak = `Member capital ${capital} above the balance ${balance} at block ${event.blockNumber}`;
  };

  for (const event of events) {
    const t = event.timestamp;
    if (event.transactionHash !== txOpen) {
      if (txOpen) majorityHolds();
      txOpen = event.transactionHash;
    }
    switch (event.name) {
      case "PolicyChanged": {
        const voted =
          sameTx(event) &&
          last?.kind === KIND.SetPolicy &&
          samePolicy(unpackPolicy(last.amount), event.policy);
        if (voted) touch(event, "changes");
        else if (policy !== null)
          fail("approved", "The rules changed without an executed proposal");
        if (!validPolicy(event.policy))
          fail("rules-log", "A policy event holds rules the contract forbids");
        policy = event.policy;
        break;
      }
      case "Contributed": {
        afterClose("A contribution");
        requireMember(event.member, "Contribution");
        const needsReset =
          supply !== 0n && (capital === 0n || supply > capital * MAX_SHARES_PER_UNIT);
        if (needsReset)
          fail(
            "fair-share",
            `Units were not reset before a contribution at block ${event.blockNumber}`,
          );
        const expected =
          supply === 0n
            ? event.amount * INITIAL_SHARES_PER_UNIT
            : (event.amount * supply) / capital;
        if (event.shares !== expected)
          fail(
            "fair-share",
            `${event.member} received ${event.shares} units for ${event.amount}; the rule gives ${expected}`,
          );
        const who = lower(event.member);
        shares.set(who, (shares.get(who) ?? 0n) + event.shares);
        contributed.set(who, (contributed.get(who) ?? 0n) + event.amount);
        supply += event.shares;
        capital += event.amount;
        totals.contributed += event.amount;
        pendingIn.push({
          tx: event.transactionHash,
          from: who,
          amount: event.amount,
          what: "contribution",
        });
        break;
      }
      case "SharesReset": {
        const needsReset =
          supply !== 0n && (capital === 0n || supply > capital * MAX_SHARES_PER_UNIT);
        if (!needsReset)
          fail("fair-share", `Units were reset without need at block ${event.blockNumber}`);
        if (event.previousTotalShares !== supply || event.previousMemberCapital !== capital)
          fail(
            "shares",
            `A reset reports ${event.previousTotalShares} units and ${event.previousMemberCapital} capital; the replay has ${supply} and ${capital}`,
          );
        for (const who of shares.keys()) shares.set(who, 0n);
        supply = 0n;
        capital = 0n;
        break;
      }
      case "Donated":
        afterClose("A donation");
        totals.donated += event.amount;
        pendingIn.push({
          tx: event.transactionHash,
          from: lower(event.donor),
          amount: event.amount,
          what: "donation",
        });
        break;
      case "MemberExited": {
        const who = lower(event.member);
        requireMember(event.member, "Exit");
        const units = shares.get(who) ?? 0n;
        if (event.sharesBurned !== units)
          fail("shares", `${event.member} burned ${event.sharesBurned} units but held ${units}`);
        if (event.reason === 2) {
          if (!closed) fail("closed", `${event.member} claimed before the fund was dissolved`);
          const expected = members.size === 1 ? balance : exitValue(units);
          if (event.payout !== expected)
            fail(
              "fair-share",
              `${event.member} claimed ${event.payout}; the rule gives ${expected}`,
            );
          capital -= minOf(event.payout, capital);
        } else {
          afterClose("A member exit");
          if (
            event.reason === 1 &&
            !(sameTx(event) && last?.kind === KIND.RemoveMember && last.recipient === who)
          )
            fail("approved", `${event.member} was removed without an executed proposal`);
          if (event.reason === 0 && members.size < 2)
            fail("roster", `The last member ${event.member} left`);
          const expected = exitValue(units);
          if (event.payout !== expected)
            fail(
              "fair-share",
              `${event.member} left with ${event.payout}; their share was ${expected}`,
            );
          capital -= minOf(event.payout, capital);
          touch(event, "changes");
        }
        shares.delete(who);
        supply -= units;
        members.delete(who);
        totals.exits += event.payout;
        if (event.payout !== 0n)
          pendingOut.push({
            tx: event.transactionHash,
            to: who,
            amount: event.payout,
            what: "exit",
          });
        break;
      }
      case "ProposalCreated": {
        afterClose("A proposal");
        requireMember(event.proposer, `Proposal #${event.id}`);
        if (event.id !== BigInt(proposals.size) || proposals.has(event.id.toString()))
          fail("proposals", `Proposal #${event.id} was created out of order`);
        const size = members.size;
        let expectedRequired: number | null = null;
        if (event.kind === KIND.Replace) expectedRequired = size - 1;
        else if (threshold !== null && policy !== null) {
          const m = threshold;
          const small =
            policy.largeSpendBps === 0 ||
            (event.kind === KIND.Spend &&
              event.amount * BPS <= balance * BigInt(policy.largeSpendBps));
          expectedRequired = Number(
            small ? m : maxOf(m, minOf(BigInt(policy.largeThreshold), BigInt(size))),
          );
        }
        proposals.set(event.id.toString(), {
          kind: event.kind,
          proposer: lower(event.proposer),
          recipient: lower(event.recipient),
          amount: event.amount,
          deadline: event.deadline,
          description: event.description,
          epoch,
          createdAt: t,
          size,
          expectedRequired,
          approvals: 0,
          rejections: 0,
          vetoes: 0,
          voters: new Set(),
          vetoers: new Set(),
          rejected: false,
          vetoed: false,
          vetoedEvent: false,
          cancelled: false,
          executions: 0,
        });
        break;
      }
      case "VoteCast": {
        requireMember(event.member, `Vote on #${event.id}`);
        const p = proposal(event.id, "A vote");
        if (!p) break;
        const who = lower(event.member);
        if (p.voters.has(who)) fail("one-vote", `${event.member} voted twice on #${event.id}`);
        p.voters.add(who);
        const late = t !== undefined && t >= p.deadline;
        if (!open(p) || p.approvedAt !== undefined || p.rejected || late)
          fail(
            "one-vote",
            `A vote on #${event.id} at block ${event.blockNumber} came after voting closed`,
          );
        if (event.approve) p.approvals += 1;
        else {
          p.rejections += 1;
          const required =
            snapshot.proposals[Number(event.id)]?.required ?? p.expectedRequired ?? 0;
          if (members.size - p.rejections < required) p.rejected = true;
        }
        break;
      }
      case "ProposalApproved": {
        const p = proposal(event.id, "An approval");
        if (!p) break;
        const required = snapshot.proposals[Number(event.id)]?.required;
        if (p.approvedAt !== undefined) fail("approved", `#${event.id} was approved twice`);
        if (required === undefined || p.approvals !== required)
          fail(
            "approved",
            `#${event.id} was approved with ${p.approvals} approvals; it needs ${required ?? "?"}`,
          );
        p.approvedAt = t ?? 0n;
        p.executableAt = event.executableAt;
        p.executionDeadline = event.executionDeadline;
        if (policy && t !== undefined) {
          const base = BigInt(policy.timelock);
          const delay = p.kind === KIND.Replace ? maxOf(base, BigInt(RECOVERY_DELAY)) : base;
          if (event.executableAt - t !== delay || delay < BigInt(MIN_TIMELOCK))
            fail(
              "waiting",
              `#${event.id} waits ${event.executableAt - t} seconds; the rules require ${delay}`,
            );
        }
        if (event.executionDeadline !== event.executableAt + EXECUTION_WINDOW)
          fail(
            "waiting",
            `#${event.id} has an execution deadline other than 7 days after the wait`,
          );
        break;
      }
      case "ProposalRejected": {
        const p = proposal(event.id, "A rejection");
        if (p && !p.rejected)
          fail("tally", `#${event.id} was marked rejected without enough rejections`);
        break;
      }
      case "VetoCast": {
        requireMember(event.member, `Veto on #${event.id}`);
        const p = proposal(event.id, "A veto");
        if (!p) break;
        const who = lower(event.member);
        const timelocked =
          open(p) && p.approvedAt !== undefined && (t === undefined || t < (p.executableAt ?? 0n));
        if (p.kind === KIND.Replace && p.recipient === who) {
          // The member being replaced can stop it alone, while it is voted on or waiting (INV-46).
          const active =
            open(p) &&
            p.approvedAt === undefined &&
            !p.rejected &&
            (t === undefined || t < p.deadline);
          if (!active && !timelocked)
            fail("veto", `The owner's veto on #${event.id} came too late`);
          p.vetoed = true;
          p.vetoers.add(who);
          break;
        }
        if (!policy || policy.vetoThreshold === 0)
          fail("veto", `#${event.id} was vetoed while vetoes were disabled`);
        if (p.vetoers.has(who)) fail("veto", `${event.member} vetoed #${event.id} twice`);
        if (!timelocked) fail("veto", `A veto on #${event.id} came outside its waiting period`);
        p.vetoers.add(who);
        p.vetoes += 1;
        if (event.vetoes !== BigInt(p.vetoes))
          fail(
            "tally",
            `Veto event on #${event.id} counts ${event.vetoes}; the replay counts ${p.vetoes}`,
          );
        const limit = policy ? Math.min(policy.vetoThreshold, members.size) : 0;
        if (limit > 0 && p.vetoes >= limit) p.vetoed = true;
        break;
      }
      case "ProposalVetoed": {
        const p = proposal(event.id, "A veto result");
        if (!p) break;
        if (!p.vetoed) fail("veto", `#${event.id} was marked vetoed without enough vetoes`);
        p.vetoedEvent = true;
        break;
      }
      case "ProposalCancelled": {
        const p = proposal(event.id, "A cancellation");
        if (!p) break;
        if (lower(event.proposer) !== p.proposer)
          fail("cancel", `#${event.id} was cancelled by ${event.proposer}, not its proposer`);
        const live =
          p.approvedAt === undefined
            ? !p.rejected && (t === undefined || t < p.deadline)
            : t === undefined || t < (p.executionDeadline ?? 0n);
        if (!open(p) || !live) fail("cancel", `#${event.id} was cancelled after it ended`);
        p.cancelled = true;
        break;
      }
      case "ProposalExecuted": {
        afterClose(`Execution of #${event.id}`);
        const p = proposal(event.id, "An execution");
        if (!p) break;
        p.executions += 1;
        if (p.executions > 1)
          fail("executed-once", `#${event.id} was executed ${p.executions} times`);
        if (p.cancelled) fail("cancel", `#${event.id} was cancelled but executed`);
        if (p.vetoed) fail("veto", `#${event.id} was vetoed but executed`);
        if (p.epoch !== epoch)
          fail(
            "epoch",
            `#${event.id} from epoch ${p.epoch} was executed in epoch ${epoch}, after it was superseded`,
          );
        if (p.approvedAt === undefined)
          fail("approved", `#${event.id} was executed without an approval`);
        else if (
          t !== undefined &&
          (t < (p.executableAt ?? 0n) || t >= (p.executionDeadline ?? 0n))
        )
          fail(
            "waiting",
            `#${event.id} was executed at ${t}, outside ${p.executableAt}–${p.executionDeadline}`,
          );
        if (lower(event.recipient) !== p.recipient)
          fail("content", `#${event.id} paid ${event.recipient}, not the recipient voted on`);
        if (p.kind === KIND.Spend) {
          if (event.amount !== p.amount)
            fail("content", `#${event.id} paid ${event.amount}, not ${p.amount}`);
          const pool = balance - capital;
          if (event.amount > pool) {
            capital -= event.amount - pool;
            spendsFromCapital += 1;
          } else spendsFromPool += 1;
          totals.paid += event.amount;
          pendingOut.push({
            tx: event.transactionHash,
            to: p.recipient,
            amount: event.amount,
            what: `payment #${event.id}`,
          });
        } else if (p.kind === KIND.Dissolve) {
          if (event.amount !== balance - capital)
            fail(
              "closed",
              `Dissolution paid ${event.amount}; the common pool held ${balance - capital}`,
            );
          p.paid = event.amount;
          totals.paid += event.amount;
          if (event.amount !== 0n)
            pendingOut.push({
              tx: event.transactionHash,
              to: p.recipient,
              amount: event.amount,
              what: "common pool",
            });
        } else if (event.amount !== p.amount)
          fail("content", `#${event.id} executed a value other than the one voted on`);
        last = {
          tx: event.transactionHash,
          id: event.id,
          kind: p.kind,
          recipient: p.recipient,
          amount: p.amount,
        };
        break;
      }
      case "MemberAdded": {
        const who = lower(event.member);
        if (!(sameTx(event) && last?.kind === KIND.AddMember && last.recipient === who))
          fail("approved", `${event.member} was added without an executed proposal`);
        if (members.has(who)) fail("roster", `${event.member} was added twice`);
        members.add(who);
        if (members.size > MAX_MEMBERS) fail("roster", `The fund grew past ${MAX_MEMBERS} members`);
        touch(event, "changes");
        break;
      }
      case "MemberReplaced": {
        const from = lower(event.oldMember);
        const to = lower(event.newMember);
        if (!(
          sameTx(event) &&
          last?.kind === KIND.Replace &&
          last.recipient === from &&
          last.amount === BigInt(to)
        ))
          fail("approved", `${event.oldMember} was replaced without an executed proposal`);
        if (!members.has(from) || members.has(to))
          fail("roster", `Invalid replacement of ${event.oldMember}`);
        members.delete(from);
        members.add(to);
        shares.set(to, (shares.get(to) ?? 0n) + (shares.get(from) ?? 0n));
        shares.delete(from);
        contributed.set(to, (contributed.get(to) ?? 0n) + (contributed.get(from) ?? 0n));
        contributed.set(from, 0n);
        touch(event, "changes");
        break;
      }
      case "ThresholdChanged": {
        if (sameTx(event) && last?.kind === KIND.SetThreshold) {
          if (event.threshold !== last.amount)
            fail("content", "The threshold changed to a value nobody voted on");
        } else {
          // `_clampThreshold` after a member joined or left keeps a strict majority of the new count.
          const n = BigInt(members.size);
          if (threshold !== null) {
            const clamped = minOf(maxOf(threshold, n / 2n + 1n), n);
            if (event.threshold !== clamped)
              fail(
                "approved",
                `The threshold moved to ${event.threshold}; clamping gives ${clamped}`,
              );
          }
          const entry = changes.get(event.transactionHash);
          if (!entry?.changes)
            fail("approved", "The threshold changed without an executed proposal");
        }
        threshold = event.threshold;
        latestThreshold = event.threshold;
        touch(event, "changes");
        break;
      }
      case "EvidenceAttached":
        requireMember(event.member, `Attachment for #${event.id}`);
        proposal(event.id, "An attachment");
        break;
      case "EpochAdvanced":
        if (event.epoch !== epoch + 1)
          fail("epoch", `Epoch jumped from ${epoch} to ${event.epoch}`);
        epoch = event.epoch;
        touch(event, "advances");
        break;
      case "FundClosed": {
        const p = proposals.get(event.proposalId.toString());
        if (!(sameTx(event) && last?.kind === KIND.Dissolve && last.id === event.proposalId) || !p)
          fail("closed", "The fund closed without an executed dissolution");
        else if (lower(event.commonPoolRecipient) !== p.recipient)
          fail(
            "closed",
            `The common pool went to ${event.commonPoolRecipient}, not the recipient voted on`,
          );
        if (event.balance !== balance || event.memberCapital !== capital)
          fail(
            "closed",
            `Dissolution reports balance ${event.balance} and capital ${event.memberCapital}; the replay has ${balance} and ${capital}`,
          );
        if (event.commonPoolPaid !== event.balance - event.memberCapital)
          fail("closed", "Dissolution paid other than the whole common pool");
        if (closed) fail("closed", "The fund closed twice");
        closed = true;
        closedBy = event.proposalId.toString();
        touch(event, "changes");
        break;
      }
      case "TokenIn": {
        balance += event.amount;
        const index = pendingIn.findIndex(
          (item) =>
            item.tx === event.transactionHash &&
            item.from === lower(event.from) &&
            item.amount === event.amount,
        );
        if (index >= 0) pendingIn.splice(index, 1);
        else {
          direct += event.amount;
          directCount += 1;
        }
        checkCapital(event);
        break;
      }
      case "TokenOut": {
        const index = pendingOut.findIndex(
          (item) =>
            item.tx === event.transactionHash &&
            item.to === lower(event.to) &&
            item.amount === event.amount,
        );
        if (index >= 0) pendingOut.splice(index, 1);
        else
          fail(
            "outflows",
            `${event.amount} base units left to ${event.to} without a payment or exit`,
          );
        if (event.amount > balance)
          fail("balance", `More tokens left than the fund held at block ${event.blockNumber}`);
        balance -= event.amount;
        checkCapital(event);
        break;
      }
    }
  }

  if (txOpen) majorityHolds();

  // 3. Compare the replay with the contract.
  const checks: AuditCheck[] = [];
  const add = (id: string, label: string, detail: string) =>
    checks.push({ id, label, ok: !problems.has(id), detail: problems.get(id) ?? detail });
  const fundEvents = events.filter(
    (event) => event.name !== "TokenIn" && event.name !== "TokenOut",
  );

  for (const [tx, entry] of changes)
    if (entry.changes > 0 !== (entry.advances === 1) || entry.advances > 1)
      fail(
        "epoch",
        `Transaction ${tx} changed members or rules without advancing the epoch exactly once`,
      );
  if (epoch !== snapshot.epoch)
    fail("epoch", `Contract epoch ${snapshot.epoch}; events reach ${epoch}`);

  const ids = snapshot.proposals.map((_, index) => index);
  let exact = 0;
  if (proposals.size !== snapshot.proposals.length)
    fail(
      "proposals",
      `Contract reports ${snapshot.proposals.length} proposals; events create ${proposals.size}`,
    );
  for (const index of ids) {
    const record = snapshot.proposals[index] as SharedProposalRecord;
    const p = proposals.get(String(index));
    if (!p) continue;
    const amount = p.kind === KIND.Dissolve && record.executed ? (p.paid ?? 0n) : p.amount;
    if (
      lower(record.proposer) !== p.proposer ||
      lower(record.recipient) !== p.recipient ||
      record.kind !== p.kind ||
      record.amount !== amount ||
      record.deadline !== p.deadline ||
      record.description !== p.description ||
      record.epoch !== p.epoch ||
      record.approvedAt !== (p.approvedAt ?? 0n) ||
      record.executableAt !== (p.executableAt ?? 0n) ||
      record.executionDeadline !== (p.executionDeadline ?? 0n)
    )
      fail("content", `Proposal #${index} differs from its creation and approval events`);
    if (p.createdAt !== undefined && p.deadline !== p.createdAt + snapshot.votingDuration)
      fail(
        "content",
        `Proposal #${index} has a voting deadline other than the fund's voting period`,
      );
    if (
      record.approvals !== p.approvals ||
      record.rejections !== p.rejections ||
      record.vetoes !== p.vetoes
    )
      fail(
        "tally",
        `#${index}: contract ${record.approvals}/${record.rejections}/${record.vetoes}, events ${p.approvals}/${p.rejections}/${p.vetoes}`,
      );
    if (record.executed !== (p.executions === 1))
      fail(
        "executed-once",
        `#${index}: contract says executed=${record.executed}; events show ${p.executions} executions`,
      );
    if (record.cancelled !== p.cancelled)
      fail("cancel", `#${index}: cancellation differs from its events`);
    if (record.isVetoed !== p.vetoed || p.vetoed !== p.vetoedEvent)
      fail("veto", `#${index}: veto result differs from its events`);
    const low = p.kind === KIND.Replace ? p.size - 1 : minThreshold(p.size);
    const high = p.kind === KIND.Replace ? p.size - 1 : p.size;
    if (p.expectedRequired !== null) exact += 1;
    if (
      p.expectedRequired !== null
        ? record.required !== p.expectedRequired
        : record.required < low || record.required > high
    )
      fail(
        "required",
        `#${index} needs ${record.required} approvals; the rules at creation give ${p.expectedRequired ?? `${low}–${high}`}`,
      );
    if (p.kind === KIND.Replace && p.size < 3)
      fail("required", `Replacement #${index} was proposed with fewer than 3 members`);
  }

  for (const item of pendingIn)
    fail(
      "inflows",
      `The ${item.what} of ${item.amount} by ${item.from} brought in no matching tokens`,
    );
  for (const item of pendingOut)
    fail("outflows", `The ${item.what} of ${item.amount} to ${item.to} sent no matching tokens`);

  if (balance !== snapshot.balance)
    fail("balance", `Token transfers leave ${balance}; the token reports ${snapshot.balance}`);
  const accounted = totals.contributed + totals.donated - totals.paid - totals.exits;
  if (snapshot.balance < accounted)
    fail("balance", `Balance ${snapshot.balance} is below the ${accounted} the events account for`);

  const totalPairs: [string, bigint, bigint][] = [
    ["totalContributed", snapshot.totalContributed, totals.contributed],
    ["totalDonated", snapshot.totalDonated, totals.donated],
    ["totalPaidOut", snapshot.totalPaidOut, totals.paid],
    ["totalExitPaid", snapshot.totalExitPaid, totals.exits],
  ];
  for (const [label, onChain, replayed] of totalPairs)
    if (onChain !== replayed) fail("totals", `${label}: contract ${onChain}, events ${replayed}`);

  let contributedSum = 0n;
  for (const who of new Set([...snapshot.contributedBy.keys(), ...contributed.keys()])) {
    const onChain = snapshot.contributedBy.get(who) ?? 0n;
    const replayed = contributed.get(who) ?? 0n;
    contributedSum += onChain;
    if (onChain !== replayed)
      fail("contributions", `${who}: contract ${onChain}, events ${replayed}`);
  }
  if (contributedSum !== snapshot.totalContributed)
    fail(
      "contributions",
      `Records add up to ${contributedSum}; totalContributed is ${snapshot.totalContributed}`,
    );

  let memberUnits = 0n;
  for (const who of new Set([...snapshot.sharesOf.keys(), ...shares.keys(), ...members])) {
    const onChain = snapshot.sharesOf.get(who) ?? 0n;
    const replayed = members.has(who) ? (shares.get(who) ?? 0n) : 0n;
    if (members.has(who)) memberUnits += onChain;
    if (onChain !== replayed)
      fail("shares", `${who}: contract ${onChain} units, events ${replayed}`);
  }
  if (memberUnits !== snapshot.totalShares || supply !== snapshot.totalShares)
    fail(
      "shares",
      `totalShares ${snapshot.totalShares}; members hold ${memberUnits}; events give ${supply}`,
    );
  if (snapshot.totalShares === 0n && snapshot.memberCapital !== 0n)
    fail("capital", "Member capital is left with no ownership units");

  if (capitalPeak) fail("capital", capitalPeak);
  if (capital !== snapshot.memberCapital)
    fail(
      "capital",
      `Contract reports member capital ${snapshot.memberCapital}; the replay gives ${capital}`,
    );
  if (snapshot.memberCapital > snapshot.balance)
    fail(
      "capital",
      `Member capital ${snapshot.memberCapital} is above the balance ${snapshot.balance}`,
    );

  const current = snapshot.members.map(lower);
  const distinct = new Set(current);
  const minimum = snapshot.closed ? 0 : 1;
  if (distinct.size !== current.length || current.length < minimum || current.length > MAX_MEMBERS)
    fail("roster", `${current.length} members, ${distinct.size} distinct`);
  if (distinct.size !== members.size || [...members].some((who) => !distinct.has(who)))
    fail("roster", "Current members differ from the membership events");

  const n = BigInt(current.length);
  if (!snapshot.closed && (snapshot.threshold * 2n <= n || snapshot.threshold > n))
    fail("threshold", `${snapshot.threshold} of ${current.length} is not a strict majority`);

  if (!policy || !samePolicy(policy, snapshot.policy))
    fail("rules-log", "The contract's rules differ from the latest policy event");
  if (latestThreshold !== null && latestThreshold !== snapshot.threshold)
    fail(
      "rules-log",
      `Latest threshold event says ${latestThreshold}; the contract says ${snapshot.threshold}`,
    );
  if (threshold !== null && threshold !== snapshot.threshold)
    fail(
      "rules-log",
      `The replayed threshold ${threshold} differs from the contract's ${snapshot.threshold}`,
    );

  if (closed !== snapshot.closed)
    fail("closed", `Contract says closed=${snapshot.closed}; events say ${closed}`);

  const executed = [...proposals.values()].filter((p) => p.executions > 0).length;
  const supplyText = `${counted(current.length, "member")}, ${counted(snapshot.totalShares, "unit")}`;
  add(
    "actors",
    "Only members contribute, propose, vote, veto and attach evidence",
    `Checked ${fundEvents.length} events in order`,
  );
  add(
    "one-vote",
    "One vote per member per proposal, cast while voting is open",
    "No duplicate or late votes",
  );
  add(
    "proposals",
    "Every proposal has exactly one creation event",
    counted(proposals.size, "proposal"),
  );
  add(
    "content",
    "Proposals were not changed after they were created",
    "Every proposal matches its events",
  );
  add("tally", "Vote and veto totals match their events", "All totals match");
  add(
    "required",
    "Each proposal needs the approvals the rules required when it was created",
    exact === snapshot.proposals.length
      ? `${counted(exact, "proposal")} ${exact === 1 ? "matches" : "match"} the formula exactly`
      : `${exact} match the formula exactly; ${snapshot.proposals.length - exact} are within majority bounds (starting threshold unknown)`,
  );
  add(
    "approved",
    "Every executed change was approved by enough votes first",
    counted(executed, "executed proposal"),
  );
  add("executed-once", "Each proposal is executed at most once", "No duplicate executions");
  add(
    "waiting",
    "Every execution waited out the waiting period and met its deadline",
    "All waits respected",
  );
  add(
    "veto",
    "Vetoes are cast once, during the wait, and vetoed proposals never execute",
    "No violations",
  );
  add(
    "cancel",
    "Only the proposer cancels, and cancelled proposals never execute",
    "No violations",
  );
  add("epoch", "Every member or rule change supersedes open proposals", `Epoch ${snapshot.epoch}`);
  add("inflows", "Each contribution and donation brought in exactly its amount", "All matched");
  add("outflows", "Tokens leave only through executed payments, exits and claims", "All matched");
  add(
    "balance",
    "Balance equals money in minus money out",
    direct
      ? `Exact match; ${direct} base units sent directly in ${directCount} transfers belong to the common pool`
      : "Exact match",
  );
  add("totals", "Contract totals match the money events", "All four totals match");
  add("contributions", "Contribution records match contribution events", "Records and total match");
  add("shares", "Ownership units match their events", supplyText);
  add(
    "fair-share",
    "Contributions and exits are priced fairly by ownership units",
    "Every mint and payout follows the formula",
  );
  add(
    "capital",
    "Member capital follows the rules: payments use donations first",
    `${counted(spendsFromPool, "payment")} from donations only, ${spendsFromCapital} also used member capital`,
  );
  add(
    "roster",
    `Fund has up to ${MAX_MEMBERS} distinct members`,
    counted(current.length, "member"),
  );
  add(
    "threshold",
    "Required approvals remain a strict majority",
    snapshot.closed
      ? "Held until the fund was dissolved"
      : `${snapshot.threshold} / ${current.length}, held after every transaction`,
  );
  add("rules-log", "Current rules match the latest rule events", "Match");
  add(
    "closed",
    "Dissolution follows its vote, and a closed fund only pays out claims",
    closedBy === null ? "Fund is open" : `Dissolved by proposal #${closedBy}`,
  );
  return checks;
}

export type SharedAuditReport = {
  fund: Address;
  name: string;
  token: Address;
  codeSize: number;
  threshold: bigint;
  policy: FundPolicy;
  epoch: number;
  votingDuration: bigint;
  closed: boolean;
  balance: bigint;
  memberCapital: bigint;
  commonPool: bigint;
  totalContributed: bigint;
  totalDonated: bigint;
  totalPaidOut: bigint;
  totalExitPaid: bigint;
  totalShares: bigint;
  members: { address: Address; contributed: bigint; shares: bigint; exitValue: bigint }[];
  proposals: (SharedProposalRecord & { id: bigint; state: number })[];
  /** Fund events only, in order; token transfers are counted in `transfers`. */
  events: SharedFundEvent[];
  transfers: number;
  fromBlock: bigint;
  toBlock: bigint;
  checks: AuditCheck[];
};

const transferEvent = parseAbiItem(
  "event Transfer(address indexed from,address indexed to,uint256 value)",
);

/** Reads a `SharedFund`, its event log and its token transfers from `client`, and checks one against the other. */
export async function auditSharedFund(
  client: PublicClient,
  fund: Address,
  options: { fromBlock?: bigint; chunk?: bigint; onProgress?: (message: string) => void } = {},
): Promise<SharedAuditReport> {
  const say = options.onProgress ?? (() => undefined);
  const atBlock = await client.getBlockNumber({ cacheTime: 0 });
  const read = <T>(functionName: string, args: readonly unknown[] = [], blockNumber = atBlock) =>
    client.readContract({
      address: fund,
      abi: sharedFundAbi,
      functionName: functionName as never,
      args: args as never,
      blockNumber,
    }) as Promise<T>;

  say("Reading contract state…");
  const code = await client.getCode({ address: fund, blockNumber: atBlock });
  if (!code || code === "0x")
    throw new Error("No contract found at this address on the selected network");
  if ((await read<bigint>("sharedFundVersion").catch(() => 0n)) !== 1n)
    throw new Error("This address is not a SharedFund");
  const [
    name,
    token,
    threshold,
    epoch,
    votingDuration,
    members,
    rawPolicy,
    closed,
    memberCapital,
    totalShares,
    totalContributed,
    totalDonated,
    totalPaidOut,
    totalExitPaid,
    count,
  ] = await Promise.all([
    read<string>("name"),
    read<Address>("token"),
    read<bigint>("threshold"),
    read<number>("epoch"),
    read<bigint>("votingDuration"),
    read<readonly Address[]>("members"),
    read<readonly [number, number, number, number]>("policy"),
    read<boolean>("closed"),
    read<bigint>("memberCapital"),
    read<bigint>("totalShares"),
    read<bigint>("totalContributed"),
    read<bigint>("totalDonated"),
    read<bigint>("totalPaidOut"),
    read<bigint>("totalExitPaid"),
    read<bigint>("proposalCount"),
  ]);
  const policy: FundPolicy = {
    largeSpendBps: Number(rawPolicy[0]),
    largeThreshold: Number(rawPolicy[1]),
    timelock: Number(rawPolicy[2]),
    vetoThreshold: Number(rawPolicy[3]),
  };
  const balance = await client.readContract({
    address: token,
    abi: tokenAbi,
    functionName: "balanceOf",
    args: [fund],
    blockNumber: atBlock,
  });

  const proposals: SharedAuditReport["proposals"] = [];
  const ids = Array.from({ length: Number(count) }, (_, index) => BigInt(index));
  for (let start = 0; start < ids.length; start += 40) {
    const rows = await Promise.all(
      ids.slice(start, start + 40).map(async (id) => {
        const [raw, state] = await Promise.all([
          read<
            Omit<
              SharedProposalRecord,
              "approvals" | "rejections" | "epoch" | "vetoes" | "required"
            > & {
              approvals: number | bigint;
              rejections: number | bigint;
              epoch: number | bigint;
              vetoes: number | bigint;
              required: number | bigint;
            }
          >("getProposal", [id]),
          read<number>("state", [id]),
        ]);
        return {
          ...raw,
          id,
          state: Number(state),
          approvals: Number(raw.approvals),
          rejections: Number(raw.rejections),
          epoch: Number(raw.epoch),
          vetoes: Number(raw.vetoes),
          required: Number(raw.required),
          kind: Number(raw.kind),
        };
      }),
    );
    proposals.push(...rows);
  }

  say("Finding the deployment block…");
  const fromBlock = options.fromBlock ?? (await firstBlockWithCode(client, fund, atBlock));
  const chunk = options.chunk ?? 5_000n;
  const events: SharedFundEvent[] = [];
  for (let start = fromBlock; start <= atBlock; start += chunk) {
    const end = start + chunk - 1n > atBlock ? atBlock : start + chunk - 1n;
    say(`Reading events from block ${start} to ${end}…`);
    const [logs, incoming, outgoing] = await Promise.all([
      client.getLogs({ address: fund, events: sharedFundEventAbi, fromBlock: start, toBlock: end }),
      client.getLogs({
        address: token,
        event: transferEvent,
        args: { to: fund },
        fromBlock: start,
        toBlock: end,
      }),
      client.getLogs({
        address: token,
        event: transferEvent,
        args: { from: fund },
        fromBlock: start,
        toBlock: end,
      }),
    ]);
    const at = (log: { blockNumber: bigint; logIndex: number; transactionHash: Hex }) => ({
      blockNumber: log.blockNumber,
      logIndex: log.logIndex,
      transactionHash: log.transactionHash,
    });
    for (const log of incoming)
      if (lower(log.args.from ?? "") !== lower(fund))
        events.push({
          ...at(log),
          name: "TokenIn",
          from: log.args.from as Address,
          amount: log.args.value as bigint,
        });
    for (const log of outgoing)
      if (lower(log.args.to ?? "") !== lower(fund))
        events.push({
          ...at(log),
          name: "TokenOut",
          to: log.args.to as Address,
          amount: log.args.value as bigint,
        });
    for (const log of logs) {
      const a = log.args as Record<string, unknown>;
      const position = at(log);
      switch (log.eventName) {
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
        case "MemberExited":
          events.push({
            ...position,
            name: "MemberExited",
            member: a.member as Address,
            reason: Number(a.reason),
            sharesBurned: a.sharesBurned as bigint,
            payout: a.payout as bigint,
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
            deadline: BigInt(a.deadline as bigint),
            kind: Number(a.kind),
            description: a.description as string,
          });
          break;
        case "ProposalApproved":
          events.push({
            ...position,
            name: "ProposalApproved",
            id: a.id as bigint,
            executableAt: BigInt(a.executableAt as bigint),
            executionDeadline: BigInt(a.executionDeadline as bigint),
          });
          break;
        case "EpochAdvanced":
          events.push({ ...position, name: "EpochAdvanced", epoch: Number(a.epoch) });
          break;
        default:
          // The other events carry their arguments under the names this module uses.
          events.push({ ...position, name: log.eventName, ...a } as SharedFundEvent);
      }
    }
  }

  // Time rules (voting deadline, waiting period, execution deadline) are judged by block time.
  const blocks = [
    ...new Set(
      events
        .filter((event) => event.name !== "TokenIn" && event.name !== "TokenOut")
        .map((event) => event.blockNumber),
    ),
  ];
  const times = new Map<bigint, bigint>();
  for (let start = 0; start < blocks.length; start += 20)
    for (const block of await Promise.all(
      blocks.slice(start, start + 20).map((blockNumber) => client.getBlock({ blockNumber })),
    ))
      times.set(block.number, block.timestamp);
  for (const event of events) event.timestamp = times.get(event.blockNumber);

  const addresses = new Set(members.map(lower));
  for (const event of events) {
    if (
      event.name === "Contributed" ||
      event.name === "MemberExited" ||
      event.name === "MemberAdded"
    )
      addresses.add(lower(event.member));
    if (event.name === "MemberReplaced") {
      addresses.add(lower(event.oldMember));
      addresses.add(lower(event.newMember));
    }
  }
  const sharesOf = new Map<string, bigint>();
  const contributedBy = new Map<string, bigint>();
  const list = [...addresses];
  for (let start = 0; start < list.length; start += 20)
    await Promise.all(
      list.slice(start, start + 20).map(async (who) => {
        const [units, given] = await Promise.all([
          read<bigint>("sharesOf", [who]),
          read<bigint>("contributedBy", [who]),
        ]);
        sharesOf.set(who, units);
        contributedBy.set(who, given);
      }),
    );
  const exitValues = await Promise.all(
    members.map((member) =>
      closed ? read<bigint>("previewClaim", [member]) : read<bigint>("previewExit", [member]),
    ),
  );

  // The constructor emits no threshold or member events; read them from the `createFund` call that deployed it.
  let initialThreshold: bigint | undefined;
  let founders: readonly Address[] | undefined;
  const deployment = events
    .filter((event) => event.name !== "TokenIn" && event.name !== "TokenOut")
    .sort(order)[0];
  if (deployment?.name === "PolicyChanged") {
    const transaction = await client
      .getTransaction({ hash: deployment.transactionHash })
      .catch(() => null);
    try {
      const call =
        transaction && decodeFunctionData({ abi: sharedFactoryAbi, data: transaction.input });
      if (call?.functionName === "createFund") {
        founders = call.args[1];
        initialThreshold = call.args[2];
      }
    } catch {
      // Not deployed through a factory call this module knows: check required approvals by bounds only.
    }
  }

  const snapshot: SharedFundSnapshot = {
    members,
    threshold,
    ...(initialThreshold === undefined ? {} : { initialThreshold }),
    ...(founders === undefined ? {} : { founders }),
    policy,
    epoch: Number(epoch),
    closed,
    votingDuration,
    balance,
    memberCapital,
    totalShares,
    totalContributed,
    totalDonated,
    totalPaidOut,
    totalExitPaid,
    sharesOf,
    contributedBy,
    proposals,
  };
  const sorted = events.sort(order);
  return {
    fund,
    name,
    token,
    codeSize: (code.length - 2) / 2,
    threshold,
    policy,
    epoch: Number(epoch),
    votingDuration,
    closed,
    balance,
    memberCapital,
    commonPool: balance - memberCapital,
    totalContributed,
    totalDonated,
    totalPaidOut,
    totalExitPaid,
    totalShares,
    members: members.map((address, index) => ({
      address,
      contributed: contributedBy.get(lower(address)) ?? 0n,
      shares: sharesOf.get(lower(address)) ?? 0n,
      exitValue: exitValues[index] ?? 0n,
    })),
    proposals,
    events: sorted.filter((event) => event.name !== "TokenIn" && event.name !== "TokenOut"),
    transfers:
      sorted.length -
      sorted.filter((event) => event.name !== "TokenIn" && event.name !== "TokenOut").length,
    fromBlock,
    toBlock: atBlock,
    checks: checkSharedFund(snapshot, sorted),
  };
}
