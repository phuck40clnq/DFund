import { useEffect, useState } from "react";
import { api } from "../api";
import { Inbox } from "../components/Inbox";
import { Notice } from "../ui";
import type { EvmWallet } from "../chain";

export function Tasks({ wallet }: { wallet: EvmWallet }) {
  const [funds, setFunds] = useState<{ name: string; fund_address: string }[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    api<{ funds: { name: string; fund_address: string }[] }>("/funds")
      .then((data) => {
        if (!cancelled) setFunds(data.funds);
      })
      .catch((cause: Error) => {
        if (!cancelled) setError(cause.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <div className="tasks-workspace">
      <header className="workspace-heading">
        <h1>My tasks</h1>
      </header>
      {error ? (
        <Notice message={error} kind="error" />
      ) : funds === null ? (
        <p role="status">Loading tasks...</p>
      ) : (
        <Inbox funds={funds} wallet={wallet} showEmpty />
      )}
    </div>
  );
}
