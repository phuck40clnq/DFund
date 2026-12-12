import { useState } from "react";
import type { User } from "../api";
import { injectedProvider } from "../injectedWallet.ts";
import { signInWithWallet, walletProblem } from "../walletSession.ts";

/** "Sign in with MetaMask" (A3). Hidden when the browser has no wallet extension. */
export function WalletSignIn({
  disabled = false,
  onSignedIn,
}: {
  disabled?: boolean;
  onSignedIn: (user: User) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const provider = injectedProvider();
  if (!provider) return null;
  async function signIn() {
    if (busy || !provider) return;
    setBusy(true);
    setError("");
    try {
      onSignedIn(await signInWithWallet(provider));
    } catch (cause) {
      setError(walletProblem(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <small>Or use a wallet you already have.</small>
      <button
        type="button"
        className="secondary"
        disabled={disabled || busy}
        onClick={() => void signIn()}
      >
        {busy ? "Waiting for MetaMask..." : "Sign in with MetaMask"}
      </button>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
