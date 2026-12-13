import { useEffect, useState } from "react";
import { api, json } from "../api";
import { Notice } from "../ui";

type Candidate = { username: string; displayName: string; pending: boolean };

export function FundFriendInvites({
  fund,
  endpoint,
  disabled = false,
  syncKey,
  onInvited,
}: {
  fund?: string;
  endpoint?: string;
  disabled?: boolean;
  syncKey?: string;
  onInvited?: () => void;
}) {
  const [friends, setFriends] = useState<Candidate[] | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState("");
  const target = endpoint ?? `/funds/${fund}/friend-invites`;
  useEffect(() => {
    const controller = new AbortController();
    void api<{ friends: Candidate[] }>(target, { signal: controller.signal })
      .then(({ friends }) => {
        if (!controller.signal.aborted) setFriends(friends);
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [target, syncKey]);

  async function invite(username: string) {
    setSending(username);
    setError("");
    try {
      await api(target, { method: "POST", body: json({ username }) });
      setFriends(
        (previous) =>
          previous?.map((friend) =>
            friend.username === username ? { ...friend, pending: true } : friend,
          ) ?? null,
      );
      onInvited?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send the fund invite.");
    } finally {
      setSending(null);
    }
  }

  return (
    <div className="fund-friend-invites">
      {error && <Notice message={error} kind="error" />}
      {!friends && !error && <p role="status">Loading friends…</p>}
      {friends?.length === 0 && <p className="muted">No friends available to invite.</p>}
      <ul className="friend-list">
        {friends?.map((friend) => (
          <li className="friend-row" key={friend.username}>
            <strong className="friend-name">{friend.displayName}</strong>
            {friend.pending ? (
              <span className="pill" role="status">
                Invite sent
              </span>
            ) : (
              <button
                type="button"
                className="secondary"
                aria-label={`Invite ${friend.displayName} to the fund`}
                disabled={disabled || sending !== null}
                onClick={() => void invite(friend.username)}
              >
                {sending === friend.username ? "Sending…" : "Invite"}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
