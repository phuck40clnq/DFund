import { fundDisplayName } from "../fundDisplayName";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getAddress } from "viem";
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
  key: string;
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
              key: `request-${request.id}`,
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
            key: `${fund}-${id}-mine`,
            title: `Your wallet is being replaced: ${summary}`,
            action: "Veto the replacement if you did not request it",
            tone: "red",
          });
        if (state === ProposalState.Active && vote === 0)
          tasks.push({
            ...base,
            key: `${fund}-${id}-vote`,
            action: "Your vote is needed",
            tone: "amber",
          });
        if (state === ProposalState.Approved && vote === 1)
          tasks.push({
            ...base,
            key: `${fund}-${id}-go`,
            action: delay > 0 ? "Approved: ready to queue" : "Approved: ready to execute",
            tone: "green",
          });
        if (state === ProposalState.Queued) {
          const ready = now >= proposal.proposal.executableAt;
          if (ready && vote === 1)
            tasks.push({
              ...base,
              key: `${fund}-${id}-exec`,
              action: "Waiting period ended: ready to execute",
              tone: "green",
            });
          if (!ready && !vetoed && info.policy.vetoThreshold > 0 && !ownRecovery)
            tasks.push({
              ...base,
              key: `${fund}-${id}-veto`,
              action: "Waiting: you can veto",
              tone: "amber",
            });
        }
      }
      return tasks;
    }),
  );
  return perFund.flat();
}

export function Inbox({
  funds,
  wallet,
  showEmpty = false,
}: {
  funds: { fund_address: string; name: string }[];
  wallet: EvmWallet;
  showEmpty?: boolean;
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
  useAutoRefresh(load, false, localDemo ? 8000 : 30000);
  useEffect(() => {
    if (!funds.length) return;
    queueMicrotask(() => {
      load().catch(() => setTasks([]));
    });
  }, [funds, load]);
  if (loadError && showEmpty)
    return (
      <section className="empty" role="status">
        <h2>Could not load tasks</h2>
        <button className="secondary" onClick={() => void load()}>
          Try again
        </button>
      </section>
    );
  if (!tasks || tasks.length === 0)
    return showEmpty ? (
      <section className="empty" role="status">
        <h2>{funds.length > 0 && tasks === null ? "Loading tasks..." : "No pending tasks"}</h2>
        <Link className="secondary" to="/">
          View funds
        </Link>
      </section>
    ) : null;
  return (
    <section className="section inbox">
      <div className="section-title">
        <h2>Pending actions</h2>
        <span className="pill amber">{tasks.length}</span>
      </div>
      <div className="inbox-list">
        {tasks.map((task) => (
          <Link className="proposal-row" to={task.to} key={task.key}>
            <div>
              <strong>{task.title}</strong>
              <small>
                {task.fundName} · {task.action}
              </small>
            </div>
            <span className={`pill ${task.tone}`}>Open →</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
