import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, json } from "../api";
import { fundDisplayName } from "../fundDisplayName";
import { useAutoRefresh } from "../hooks";
import { Notice } from "../ui";

type Invitation = {
  id: string;
  fundName: string;
  inviter: string;
  role?: "approver" | "member";
};

export function FundInvitations() {
  const navigate = useNavigate();
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const activeRead = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    activeRead.current?.abort();
    const controller = new AbortController();
    activeRead.current = controller;
    try {
      const { invites } = await api<{ invites: Invitation[] }>("/fund-friend-invites", {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setInvites(invites);
      setError("");
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : "Could not load fund invitations.");
    }
  }, []);
  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => {
      if (mounted) void refresh();
    });
    return () => {
      mounted = false;
      activeRead.current?.abort();
    };
  }, [refresh]);
  useAutoRefresh(refresh, busy);

  async function respond(invite: Invitation, action: "accept" | "decline") {
    activeRead.current?.abort();
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const result = await api<{ fundAddress: string | null; role?: string }>(
        `/fund-friend-invites/${invite.id}`,
        {
          method: "PATCH",
          body: json({ action }),
        },
      );
      setInvites((previous) => previous.filter((entry) => entry.id !== invite.id));
      if (result.fundAddress) navigate(`/fund/${result.fundAddress}`);
      else if (action === "accept" && (result.role ?? invite.role) === "approver")
        setStatus(
          `Joined ${fundDisplayName(invite.fundName)} as an approver. The creator can activate the fund when setup is ready.`,
        );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not respond to the fund invite.");
    } finally {
      setBusy(false);
    }
  }

  if (!invites.length && !error && !status) return null;
  return (
    <section className="card form-card" aria-labelledby="fund-invitations-heading">
      <h2 id="fund-invitations-heading">Fund invitations</h2>
      {status && <Notice message={status} kind="success" />}
      {error && <Notice message={error} kind="error" />}
      <ul className="friend-list">
        {invites.map((invite) => (
          <li className="friend-row" key={invite.id}>
            <div className="friend-name">
              <strong>{fundDisplayName(invite.fundName)}</strong>
              <small>
                Invited by {invite.inviter}
                {invite.role === "approver" ? " · Approver" : ""}
              </small>
            </div>
            <div className="friend-actions">
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() => void respond(invite, "accept")}
              >
                Join fund
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => void respond(invite, "decline")}
              >
                Decline
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
