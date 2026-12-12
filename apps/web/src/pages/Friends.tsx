import { useState, type FormEvent } from "react";
import { api, json } from "../api";
import { usernameIssue } from "../credentialValidation";
import { useAutoRefresh } from "../hooks";
import {
  relationshipLabels,
  sendFriendRequest,
  useFriendships,
  type Person,
  type Relationship,
} from "../friendships";
import { Notice } from "../ui";
import { FundInvitations } from "../components/FundInvitations";

type Action = "accept" | "decline" | "cancel" | "remove";
type SearchResult = { person: (Person & { username: string }) | null };
const actions = {
  accept: { label: "Accept", message: "Friend request accepted." },
  decline: { label: "Decline", message: "Friend request declined." },
  cancel: { label: "Cancel request", message: "Friend request canceled." },
  remove: { label: "Remove friend", message: "Friend removed." },
};

function PersonName({ person }: { person: Person }) {
  const username = person.username && `@${person.username}`;
  const useUsername = username && person.username === person.displayName;
  return (
    <div className="friend-name">
      <strong>{useUsername ? username : person.displayName}</strong>
      {username && !useUsername && <small>{username}</small>}
    </div>
  );
}

export function Friends() {
  const { relationships, listError, refresh } = useFriendships();
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  useAutoRefresh(refresh, busy);

  const person = result?.person;
  const existing = person && relationships?.find((entry) => entry.username === person.username);
  const incoming = relationships?.filter(({ status }) => status === "incoming") ?? [];
  const outgoing = relationships?.filter(({ status }) => status === "outgoing") ?? [];
  const friends = relationships?.filter(({ status }) => status === "friend") ?? [];

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const username = query.trim().replace(/^@/, "");
    const problem = usernameIssue(username);
    setResult(null);
    setStatus("");
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      setResult(
        await api<SearchResult>(`/friendships/search?${new URLSearchParams({ username })}`),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Search failed.");
    } finally {
      setBusy(false);
    }
  }

  async function update(mutate: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await mutate();
      setStatus(message);
      setResult(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update your friends.");
    } finally {
      await refresh();
      setBusy(false);
    }
  }

  function renderRow(person: Relationship, choices: Action[]) {
    return (
      <li className="friend-row" key={person.id}>
        <PersonName person={person} />
        <div className="friend-actions">
          {choices.map((action) => (
            <button
              key={action}
              type="button"
              className={action === "accept" ? "primary" : "secondary"}
              disabled={busy}
              onClick={() =>
                void update(
                  () =>
                    api(`/friendships/${person.id}`, { method: "PATCH", body: json({ action }) }),
                  actions[action].message,
                )
              }
            >
              {actions[action].label}
            </button>
          ))}
        </div>
      </li>
    );
  }

  return (
    <div className="friends-page">
      <header className="page-heading">
        <h1>Friends</h1>
      </header>
      {(error || listError) && <Notice message={error || listError} kind="error" />}
      {status && <Notice message={status} kind="success" />}
      <FundInvitations />
      <section className="card form-card" aria-labelledby="find-friends-heading">
        <h2 id="find-friends-heading">Find friends</h2>
        <form className="friend-search" onSubmit={search}>
          <label>
            Username
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setResult(null);
              }}
              placeholder="@username"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={31}
              required
              disabled={busy}
            />
          </label>
          <button className="primary" disabled={busy}>
            Search
          </button>
        </form>
        {person ? (
          <div className="friend-row">
            <PersonName person={person} />
            {existing ? (
              <span className="pill">{relationshipLabels[existing.status]}</span>
            ) : (
              <button
                type="button"
                className="primary"
                disabled={busy || relationships === null}
                onClick={() =>
                  void update(() => sendFriendRequest(person.username), "Friend request sent.")
                }
              >
                Add friend
              </button>
            )}
          </div>
        ) : (
          result && <p role="status">No user found.</p>
        )}
      </section>
      {relationships === null ? (
        !listError && <p role="status">Loading friends…</p>
      ) : (
        <div className="two-columns friends-lists">
          <section className="card form-card" aria-labelledby="friend-requests-heading">
            <h2 id="friend-requests-heading">Friend requests</h2>
            {incoming.length > 0 && (
              <>
                <h3>Received</h3>
                <ul className="friend-list">
                  {incoming.map((person) => renderRow(person, ["accept", "decline"]))}
                </ul>
              </>
            )}
            {outgoing.length > 0 && (
              <>
                <h3>Sent</h3>
                <ul className="friend-list">
                  {outgoing.map((person) => renderRow(person, ["cancel"]))}
                </ul>
              </>
            )}
            {!incoming.length && !outgoing.length && <p className="muted">No pending requests.</p>}
          </section>
          <section className="card form-card" aria-labelledby="your-friends-heading">
            <h2 id="your-friends-heading">Your friends</h2>
            {friends.length ? (
              <ul className="friend-list">
                {friends.map((person) => renderRow(person, ["remove"]))}
              </ul>
            ) : (
              <p className="muted">No friends yet.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
