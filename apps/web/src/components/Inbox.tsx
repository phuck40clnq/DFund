import { fundDisplayName } from "../fundDisplayName";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getAddress, type Address } from "viem";
import {
  isSharedFund,
  readSharedFund,
  SharedKind,
  SharedState,
  sharedFundAbi,
  sharedOpenStates,
  sharedProposalList,
  stateView,
} from "../sharedChain";
import { ProposalState, waitFor } from "@dfund/shared";
import { useAutoRefresh } from "../hooks";
import { proposalStates } from "../proposalData";
import { api } from "../api";
import { proposalSummary } from "../proposalText";
import {
  Kind,
  fundAbi,
  localDemo,
  publicClient,
  readFund,
  readProposal,
  type EvmWallet,
} from "../chain";

type Task = {
  to: string;
  fundName: string;
  title: string;
  action: string;
  tone: "amber" | "green" | "red";
};

/** Everything across the user's funds that is waiting on them, read straight from the contracts. */
async function collectTasks(funds: { fund_address: string; name: string }[], wallet: EvmWallet) {
  if (!funds.length) return [];
  const me = getAddress(wallet.address);
  const now = (await publicClient.getBlock({ blockTag: "latest" })).timestamp;
  const perFund = await Promise.all(
    funds.map(async (item) => {
      const fund = getAddress(item.fund_address);
      if (await isSharedFund(fund)) return sharedTasks(fund, fundDisplayName(item.name), me);
      const info = await readFund(fund);
      const isApprover = info.members.some((member) => member.toLowerCase() === me.toLowerCase());
      const tasks: Task[] = [];
      const states =
        info.treasury || isApprover ? await proposalStates(fund, info.proposalCount) : [];
      if (info.treasury) {
        const { requests } = await api<{
          requests: {
            id: string;
            title: string;
            creator: string;
            status: string;
            proposal_id: string | null;
            result: string;
          }[];
        }>(`/funds/${fund}/requests`);
        for (const request of requests) {
          const own = request.creator.toLowerCase() === me.toLowerCase();
          const paid =
            request.proposal_id !== null &&
            states.some(
              (row) =>
                row.id.toString() === request.proposal_id && row.state === ProposalState.Executed,
            );
          const action =
            isApprover && request.status === "submitted"
              ? "Review this funding request"
              : isApprover && request.status === "ready"
                ? "Submit for on-chain approval"
                : own && request.status === "changes_requested"
                  ? "Update your request"
                  : own && paid && !request.result
                    ? "Share the outcome of your funded request"
                    : null;
          if (action)
            tasks.push({
              to: `/requests/${request.id}`,
              fundName: fundDisplayName(item.name),
              title: request.title,
              action,
              tone: "amber",
            });
        }
      }
      if (!isApprover) return tasks;
      const open = states.filter(({ state }) => [0, 1, 6].includes(state));
      const rows = [];
      for (const { id } of open) {
        const [proposal, vote, vetoed] = await Promise.all([
          readProposal(fund, id),
          publicClient.readContract({
            address: fund,
            abi: fundAbi,
            functionName: "votes",
            args: [id, me],
          }),
          publicClient.readContract({
            address: fund,
            abi: fundAbi,
            functionName: "vetoed",
            args: [id, me],
          }),
        ]);
        rows.push({ id, proposal, vote: Number(vote), vetoed });
      }
      for (const { id, proposal, vote, vetoed } of rows) {
        const { state } = proposal;
        const kind = proposal.proposal.kind;
        const delay = waitFor(info.policy, kind);
        const summary = proposalSummary(proposal.proposal, (member) => {
          if (member.toLowerCase() === me.toLowerCase()) return "you";
          const index = info.members.findIndex(
            (approver) => approver.toLowerCase() === member.toLowerCase(),
          );
          return index >= 0 ? `Approver ${index + 1}` : "External wallet";
        });
        const base = {
          to: `/fund/${fund}/proposal/${id}`,
          fundName: fundDisplayName(item.name),
          title: `#${id} · ${proposal.proposal.description}`,
        };
        const ownRecovery =
          kind === Kind.ReplaceMember &&
          proposal.proposal.recipient.toLowerCase() === me.toLowerCase();
        if (ownRecovery && [0, 1, 6].includes(state))
          tasks.push({
            ...base,
            title: `Your wallet is being replaced: ${summary}`,
            action: "Veto the replacement if you did not request it",
            tone: "red",
          });
        if (state === ProposalState.Active && vote === 0)
          tasks.push({
            ...base,
            action: "Your vote is needed",
            tone: "amber",
          });
        if (state === ProposalState.Approved && vote === 1)
          tasks.push({
            ...base,
            action: delay > 0 ? "Approved: ready to queue" : "Approved: ready to execute",
            tone: "green",
          });
        if (state === ProposalState.Queued) {
          const ready = now >= proposal.proposal.executableAt;
          if (ready && vote === 1)
            tasks.push({
              ...base,
              action: "Waiting period ended: ready to execute",
              tone: "green",
            });
          if (!ready && !vetoed && info.policy.vetoThreshold > 0 && !ownRecovery)
            tasks.push({
              ...base,
              action: "Waiting: you can veto",
              tone: "amber",
            });
        }
      }
      return tasks;
    }),
  );
  const byDestination = new Map<string, Task>();
  for (const task of perFund.flat()) {
    const existing = byDestination.get(task.to);
    if (!existing) byDestination.set(task.to, task);
    else if (existing.action !== task.action) existing.action += ` · ${task.action}`;
  }
  return [...byDestination.values()];
}

/** SC-15 for a SharedFund: its own state table, and "Execute" for every member (R-46). */
async function sharedTasks(fund: Address, fundName: string, me: Address): Promise<Task[]> {
  const info = await readSharedFund(fund, me);
  if (!info.isMember || info.closed) return [];
  const now = Math.floor(Date.now() / 1000);
  const tasks: Task[] = [];
  for (const { id, value } of await sharedProposalList(fund, info.proposalCount)) {
    const view = stateView(value.state, value.proposal, now);
    if (!sharedOpenStates.includes(view.state)) continue;
    const [vote, vetoed] = await Promise.all([
      publicClient.readContract({
        address: fund,
        abi: sharedFundAbi,
        functionName: "votes",
        args: [id, me],
      }),
      publicClient.readContract({
        address: fund,
        abi: sharedFundAbi,
        functionName: "vetoed",
        args: [id, me],
      }),
    ]);
    const base = {
      to: `/fund/${fund}/proposal/${id}`,
      fundName,
      title: `#${id} · ${value.proposal.description}`,
    };
    const ownRecovery =
      value.proposal.kind === SharedKind.ReplaceMember &&
      value.proposal.recipient.toLowerCase() === me.toLowerCase();
    if (ownRecovery && !vetoed && view.state !== SharedState.Executable)
      tasks.push({
        ...base,
        action: "Veto the replacement if you did not request it",
        tone: "red",
      });
    else if (view.state === SharedState.Active && Number(vote) === 0)
      tasks.push({ ...base, action: "Your vote is needed", tone: "amber" });
    else if (view.state === SharedState.Executable)
      tasks.push({ ...base, action: "Waiting period ended: ready to execute", tone: "green" });
    else if (view.state === SharedState.Timelocked && info.policy.vetoThreshold > 0 && !vetoed)
      tasks.push({ ...base, action: "Waiting: you can veto", tone: "amber" });
  }
  return tasks;
}

export function Inbox({
  funds,
  wallet,
}: {
  funds: { fund_address: string; name: string }[];
  wallet: EvmWallet;
}) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const load = useCallback(async () => {
    try {
      setTasks(await collectTasks(funds, wallet));
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, [funds, wallet]);
  useAutoRefresh(load, funds.length === 0, localDemo ? 8000 : 30000);
  useEffect(() => {
    if (!funds.length) return;
    queueMicrotask(() => {
      void load();
    });
  }, [funds, load]);
  if (loadError)
    return (
      <section className="empty" role="status">
        <h2>Could not load tasks</h2>
        <button className="secondary" onClick={() => void load()}>
          Try again
        </button>
      </section>
    );
  if (!tasks || tasks.length === 0)
    return (
      <section className="empty" role="status">
        <h2>{funds.length > 0 && tasks === null ? "Loading tasks..." : "No pending tasks"}</h2>
      </section>
    );
  return (
    <section className="section inbox">
      <div className="section-title">
        <h2>Pending actions</h2>
        <span className="pill amber">{tasks.length}</span>
      </div>
      <div className="inbox-list">
        {tasks.map((task) => (
          <Link className="proposal-row" to={task.to} key={task.to}>
            <div>
              <strong>{task.title}</strong>
              <small>
                {task.fundName} · {task.action}
              </small>
            </div>
            <span className={`pill ${task.tone}`}>Open</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
