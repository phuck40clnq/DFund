import { useState, type FormEvent } from "react";
import { getAddress } from "viem";
import { api, json, type User } from "../api";
import { AddressDetails, Notice } from "../ui";
import { ExportKey } from "../components/ExportKey";
import { ConnectWallet } from "../components/ConnectWallet";
import { LinkGoogle } from "../components/LinkGoogle";
import { FieldError } from "../components/FieldError";
import { isUsernameTaken, usernameIssue, usernameTakenMessage } from "../credentialValidation";

// SC-10 of docs/plan-1112/05-app.md: wallet address, names, the R-66 label and key export (A4).
export function AccountPage({
  user,
  onUserChange,
}: {
  user: User;
  onUserChange: (user: User) => void;
}) {
  const [exporting, setExporting] = useState(false);
  return (
    <div className="narrow">
      <header className="page-heading">
        <h1>Account</h1>
      </header>
      <section className="card form-card">
        <div className="review-grid">
          <span>Username</span>
          <strong>{user.username ?? "—"}</strong>
          <span>Display name</span>
          <strong>{user.displayName}</strong>
        </div>
        <AddressDetails value={getAddress(user.address)} label="Wallet" />
        {user.keySeenByServer && (
          <Notice message="The server has seen this account's key. Create a new account for real use." />
        )}
      </section>
      {!user.username && !user.hasPassword && <ChooseUsername onChosen={onUserChange} />}
      <ConnectWallet user={user} />
      <LinkGoogle user={user} />
      {user.hasPassword && (
        <section className="card form-card">
          <h2>Export private key</h2>
          <p>
            Import the key into another wallet app to control the same address outside DFund. Anyone
            with the key controls your wallet.
          </p>
          <button className="secondary" onClick={() => setExporting(true)}>
            Export private key
          </button>
        </section>
      )}
      {exporting && <ExportKey user={user} onClose={() => setExporting(false)} />}
    </div>
  );
}

/** A MetaMask-only account made before usernames picks one, once, so friends can find it. */
function ChooseUsername({ onChosen }: { onChosen: (user: User) => void }) {
  const [username, setUsername] = useState("");
  const [touched, setTouched] = useState(false);
  const [takenUsername, setTakenUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const taken =
    takenUsername && takenUsername === username.trim().toLowerCase() ? usernameTakenMessage : "";
  const usernameError = (touched ? usernameIssue(username) : "") || taken;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setTouched(true);
    if (usernameIssue(username) || taken) return;
    setBusy(true);
    setError("");
    try {
      const { user } = await api<{ user: User }>("/account/username", {
        method: "POST",
        body: json({ username: username.trim() }),
      });
      onChosen(user);
    } catch (cause) {
      if (isUsernameTaken(cause)) setTakenUsername(username.trim().toLowerCase());
      else setError(cause instanceof Error ? cause.message : "Could not save your username.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card form-card" aria-labelledby="choose-username-title">
      <h2 id="choose-username-title">Choose a username</h2>
      <p>Friends find you and invite you to funds by your username. You can choose it only once.</p>
      <form className="form-card" onSubmit={submit} noValidate>
        <label htmlFor="choose-username">Username</label>
        <div className="credential-field">
          <input
            id="choose-username"
            autoComplete="off"
            lang="en"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            title="3-30 English letters, numbers or underscores"
            value={username}
            disabled={busy}
            aria-invalid={Boolean(usernameError)}
            aria-describedby={usernameError ? "choose-username-error" : undefined}
            onChange={(event) => {
              setUsername(event.target.value);
              setError("");
            }}
            onBlur={() => setTouched(true)}
          />
          {usernameError && <FieldError id="choose-username-error" message={usernameError} />}
        </div>
        <small>Username: 3-30 characters (a-z, A-Z, 0-9, _).</small>
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? "Saving..." : "Save username"}
        </button>
      </form>
    </section>
  );
}
