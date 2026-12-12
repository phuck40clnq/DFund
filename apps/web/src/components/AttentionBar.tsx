import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { attentionLead } from "../attention";
import { localDemo, type EvmWallet } from "../chain";
import { useAutoRefresh } from "../hooks";
import { collectTasks, type Task } from "../tasks";

/**
 * 05-app.md §5.7: what needs the viewer in `funds`, read from the contracts like the task list.
 * Nothing to do, or a failed read: the bar is not shown.
 */
export function AttentionBar({
  funds,
  wallet,
}: {
  funds: { fund_address: string; name: string }[];
  wallet: EvmWallet;
}) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const load = useCallback(async () => {
    try {
      setTasks(await collectTasks(funds, wallet));
    } catch {
      // Keep the last answer; the task page reports read errors.
    }
  }, [funds, wallet]);
  useAutoRefresh(load, funds.length === 0, localDemo ? 8000 : 30000);
  useEffect(() => {
    if (!funds.length) return;
    queueMicrotask(() => {
      void load();
    });
  }, [funds, load]);
  const lead = attentionLead(tasks);
  if (!lead) return null;
  return (
    <section className="attention-bar" aria-label="Needs you">
      <div>
        <strong>{lead.first.action}</strong>
        <small>
          {lead.first.fundName} · {lead.first.title}
        </small>
      </div>
      <div className="attention-bar-actions">
        {lead.more > 0 && (
          <Link to="/tasks">
            {lead.more} more {lead.more === 1 ? "task" : "tasks"}
          </Link>
        )}
        <Link className="primary" to={lead.first.to}>
          Open →
        </Link>
      </div>
    </section>
  );
}
