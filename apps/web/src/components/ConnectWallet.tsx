import { useState, useSyncExternalStore } from "react";
import type { User } from "../api";
import {
  activeSigner,
  disconnectSigner,
  injectedProvider,
  signerNotice,
  subscribeSigner,
} from "../injectedWallet.ts";
import { connectExistingWallet } from "../walletSession.ts";

/** SC-10 block for A5: choose whether MetaMask or the in-tab key signs for this account. */
export function ConnectWallet({ user }: { user: User }) {
  const connected = useSyncExternalStore(subscribeSigner, () =>
    Boolean(activeSigner(user.address)),
  );
  const notice = useSyncExternalStore(subscribeSigner, () => signerNotice(user.address));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const available = Boolean(injectedProvider());
  async function connect() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await connectExistingWallet(user);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not connect MetaMask.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card form-card" aria-labelledby="signing-wallet-title">
      <h2 id="signing-wallet-title">Signing wallet</h2>
      <p role="status">
        {connected
          ? "MetaMask signs for this account."
          : user.hasPassword
            ? "This browser signs with your password-protected key."
            : "This account signs with MetaMask. Connect it to sign."}
      </p>
      {notice && (
        <p className="notice error" role="alert" data-testid="signer-notice">
          {notice}
        </p>
      )}
      {!available ? (
        <small>Install MetaMask in this browser to sign with it.</small>
      ) : connected ? (
        user.hasPassword && (
          <button type="button" className="secondary" onClick={disconnectSigner}>
            Stop using MetaMask
          </button>
        )
      ) : (
        <>
          <small>
            {user.hasPassword
              ? "MetaMask must hold this account's key: export it here, then import it in MetaMask."
              : "Select this account's address in MetaMask."}
          </small>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => void connect()}
          >
            {busy ? "Waiting for MetaMask..." : "Connect MetaMask"}
          </button>
        </>
      )}
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
