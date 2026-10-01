import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getAddress } from "viem";
import { ProposalState, waitFor } from "@dfund/shared";
import { useAutoRefresh } from "../hooks";
import { proposalSummary } from "../proposalText";
import {
  Kind,
  fundAbi,
  localDemo,
  publicClient,
  readFund,
  readProposal,
  shortAddress,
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

const RECENT = 15;

/** Everything across the user's funds that is waiting on them, read straight from the contracts. */
async function collectTasks(funds: { fund_address: string; name: string }[], wallet: EvmWallet) {
  const me = getAddress(wallet.address);
  const now = (await publicClient.getBlock({ blockTag: "latest" })).timestamp;
  const perFund = await Promise.all(
    funds.map(async (item) => {
      const fund = getAddress(item.fund_address);
      const info = await readFund(fund);
      if (!info.members.some((member) => member.toLowerCase() === me.toLowerCase())) return [];
      const start = info.proposalCount > BigInt(RECENT) ? info.proposalCount - BigInt(RECENT) : 0n;
      const ids = Array.from(
        { length: Number(info.proposalCount - start) },
        (_, i) => start + BigInt(i),
      );
      const rows = await Promise.all(
        ids.map(async (id) => {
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
          return { id, proposal, vote: Number(vote), vetoed };
        }),
      );
      const tasks: Task[] = [];
      for (const { id, proposal, vote, vetoed } of rows) {
        const { state } = proposal;
        const kind = proposal.proposal.kind;
        const delay = waitFor(info.policy, kind);
        const summary = proposalSummary(proposal.proposal, (address) => shortAddress(address));
        const base = {
          to: `/fund/${fund}/proposal/${id}`,
          fundName: item.name,
          title: `#${id} · ${proposal.proposal.description}`,
        };
        const ownRecovery =
          kind === Kind.ReplaceMember &&
          proposal.proposal.recipient.toLowerCase() === me.toLowerCase();
        if (ownRecovery && [0, 1, 6].includes(state))
          tasks.push({
            ...base,
            key: `${fund}-${id}-mine`,
            title: `Ví của bạn đang bị đề xuất thay: ${summary}`,
            action: "Nếu không phải bạn yêu cầu, hãy phủ quyết hoặc rời quỹ",
            tone: "red",
          });
        if (state === ProposalState.Active && vote === 0)
          tasks.push({
            ...base,
            key: `${fund}-${id}-vote`,
            action: "Cần bạn bỏ phiếu",
            tone: "amber",
          });
        if (state === ProposalState.Approved && vote === 1)
          tasks.push({
            ...base,
            key: `${fund}-${id}-go`,
            action:
              delay > 0 ? "Đã đủ phiếu: xếp hàng chờ thực thi" : "Đã đủ phiếu: có thể thực thi",
            tone: "green",
          });
        if (state === ProposalState.Queued) {
          const ready = now >= proposal.proposal.executableAt;
          if (ready && vote === 1)
            tasks.push({
              ...base,
              key: `${fund}-${id}-exec`,
              action: "Hết thời gian chờ: thực thi được",
              tone: "green",
            });
          if (!ready && !vetoed && info.policy.vetoThreshold > 0 && !ownRecovery)
            tasks.push({
              ...base,
              key: `${fund}-${id}-veto`,
              action: "Đang chờ: bạn có thể phủ quyết",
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
}: {
  funds: { fund_address: string; name: string }[];
  wallet: EvmWallet;
}) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const load = useCallback(async () => {
    setTasks(await collectTasks(funds, wallet));
  }, [funds, wallet]);
  useAutoRefresh(load, false, localDemo ? 8000 : 30000);
  useEffect(() => {
    if (!funds.length) return;
    queueMicrotask(() => {
      load().catch(() => setTasks([]));
    });
  }, [funds, load]);
  if (!tasks || tasks.length === 0) return null;
  return (
    <section className="section inbox">
      <div className="section-title">
        <h2>Việc cần làm</h2>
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
            <span className={`pill ${task.tone}`}>Mở →</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
