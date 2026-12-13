import { useState, type KeyboardEvent } from "react";
import type { User } from "../api";
import { usernameIssue, usernameTakenMessage } from "../credentialValidation";
import { injectedProvider } from "../injectedWallet.ts";
import { createWalletAccount, signInWithWallet, walletProblem } from "../walletSession.ts";
import { FieldError } from "./FieldError";

/** "Sign in with MetaMask" (A3) and "Create account with MetaMask" (A6). Hidden without a wallet extension. */
export function WalletSignIn({
  mode = "login",
  disabled = false,
  onSignedIn,
}: {
  mode?: "login" | "register";
  disabled?: boolean;
  onSignedIn: (user: User) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [username, setUsername] = useState("");
  const [touched, setTouched] = useState(false);
  const [takenUsername, setTakenUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const provider = injectedProvider();
  if (!provider) return null;
  const taken =
    takenUsername && takenUsername === username.trim().toLowerCase() ? usernameTakenMessage : "";
  const usernameError = (touched ? usernameIssue(username) : "") || taken;
  const nameIssue =
    displayName.trim().length < 2 || displayName.trim().length > 60
      ? "Display name must contain 2-60 characters."
      : "";
  async function run() {
    if (busy || !provider) return;
    if (mode === "register" && (usernameIssue(username) || taken)) {
      setTouched(true);
      document.getElementById("wallet-username")?.focus();
      return;
    }
    if (mode === "register" && nameIssue) {
      setError(nameIssue);
      document.getElementById("wallet-display-name")?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      onSignedIn(
        mode === "register"
          ? await createWalletAccount(provider, username.trim(), displayName.trim())
          : await signInWithWallet(provider),
      );
    } catch (cause) {
      const problem = walletProblem(cause);
      if (mode === "register" && problem === usernameTakenMessage) {
        setTakenUsername(username.trim().toLowerCase());
        requestAnimationFrame(() => document.getElementById("wallet-username")?.focus());
      } else setError(problem);
    } finally {
      setBusy(false);
    }
  }
  // Enter in these fields belongs to MetaMask sign-up, not to the password form around them.
  const enterRuns = (event: KeyboardEvent) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void run();
  };
  return (
    <>
      {mode === "register" ? (
        <>
          <small>
            Or create an account without a password. MetaMask keeps your key and signs; DFund never
            sees it. Friends find you by your username.
          </small>
          <label htmlFor="wallet-username">Username</label>
          <div className="credential-field">
            <input
              id="wallet-username"
              autoComplete="off"
              lang="en"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              title="3-30 English letters, numbers or underscores"
              value={username}
              disabled={disabled || busy}
              aria-invalid={Boolean(usernameError)}
              aria-describedby={usernameError ? "wallet-username-error" : undefined}
              onChange={(event) => {
                setUsername(event.target.value);
                setError("");
              }}
              onBlur={() => setTouched(true)}
              onKeyDown={enterRuns}
            />
            {usernameError && <FieldError id="wallet-username-error" message={usernameError} />}
          </div>
          <label htmlFor="wallet-display-name">Display name</label>
          <input
            id="wallet-display-name"
            autoComplete="nickname"
            maxLength={60}
            value={displayName}
            disabled={disabled || busy}
            onChange={(event) => {
              setDisplayName(event.target.value);
              setError("");
            }}
            onKeyDown={enterRuns}
          />
        </>
      ) : (
        <small>Or use a wallet you already have.</small>
      )}
      <button
        type="button"
        className="secondary"
        disabled={disabled || busy}
        onClick={() => void run()}
      >
        {busy
          ? "Waiting for MetaMask..."
          : mode === "register"
            ? "Create account with MetaMask"
            : "Sign in with MetaMask"}
      </button>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
