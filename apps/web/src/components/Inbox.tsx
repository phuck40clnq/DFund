import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAutoRefresh } from "../hooks";
import { localDemo, type EvmWallet } from "../chain";
import { collectTasks, type Task } from "../tasks";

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
