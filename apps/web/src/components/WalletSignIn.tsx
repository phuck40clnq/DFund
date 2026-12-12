import { useState } from "react";
import type { User } from "../api";
import { injectedProvider } from "../injectedWallet.ts";
import { createWalletAccount, signInWithWallet, walletProblem } from "../walletSession.ts";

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
  const [displayName, setDisplayName] = useState("");
  const provider = injectedProvider();
  if (!provider) return null;
  const nameIssue =
    displayName.trim().length < 2 || displayName.trim().length > 60
      ? "Display name must contain 2-60 characters."
      : "";
  async function run() {
    if (busy || !provider) return;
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
          ? await createWalletAccount(provider, displayName.trim())
          : await signInWithWallet(provider),
      );
    } catch (cause) {
      setError(walletProblem(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {mode === "register" ? (
        <>
          <small>
            Or create an account without a password. MetaMask keeps your key and signs; DFund never
            sees it. Friends cannot find this account by username.
          </small>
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
            onKeyDown={(event) => {
              // Enter here belongs to MetaMask sign-up, not to the password form around it.
              if (event.key === "Enter") {
                event.preventDefault();
                void run();
              }
            }}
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
