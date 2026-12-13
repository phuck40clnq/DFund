import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import type { Hex } from "viem";
import { ApiError, type User } from "../api";
import { unlockKey } from "../accountKeys";
import { passwordIssue } from "../credentialValidation";
import { PasswordInput } from "./PasswordInput";
import { injectedProvider, signerNotice, subscribeSigner } from "../injectedWallet.ts";
import { connectExistingWallet } from "../walletSession.ts";

const extensionReady = "MetaMask is connected. Press the button again to sign with MetaMask.";

export function UnlockWallet({
  user,
  onUnlock,
  onCancel,
}: {
  user: User;
  onUnlock: (key: Hex) => void;
  onCancel: (reason?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [touched, setTouched] = useState(false);
  const [incorrectPassword, setIncorrectPassword] = useState("");
  const passwordError = (touched ? passwordIssue(password, false) : "") || incorrectPassword;
  const extension = Boolean(injectedProvider());
  const notice = useSyncExternalStore(subscribeSigner, () => signerNotice(user.address));
  const hasPassword = Boolean(user.hasPassword);
  // A5: switch this account to MetaMask; the pending action fails once and the retry signs there.
  async function switchToExtension() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await connectExistingWallet(user);
      onCancel(extensionReady);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not connect MetaMask.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !hasPassword) return;
    setTouched(true);
    setIncorrectPassword("");
    if (passwordIssue(password, false)) {
      document.getElementById("unlock-password")?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      const key = await unlockKey(user, password);
      setPassword("");
      onUnlock(key);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401)
        setIncorrectPassword("Incorrect password. Try again.");
      else setError(cause instanceof Error ? cause.message : "Could not unlock the wallet.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="card modal wallet-unlock"
      aria-labelledby="unlock-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <form className="form-card" onSubmit={submit} noValidate>
        <h2 id="unlock-title">Unlock wallet</h2>
        <p>
          {hasPassword
            ? "Enter your password to sign."
            : extension
              ? "This account signs with MetaMask."
              : "This account signs with MetaMask. Install MetaMask in this browser to sign."}
        </p>
        {notice && (
          <p className="notice error" role="alert" data-testid="signer-notice">
            {notice}
          </p>
        )}
        {hasPassword && <label htmlFor="unlock-password">Password</label>}
        {hasPassword && (
          <PasswordInput
            id="unlock-password"
            error={passwordError}
            autoComplete="current-password"
            lang="en"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            required
            minLength={8}
            disabled={busy}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setIncorrectPassword("");
            }}
            onBlur={() => setTouched(true)}
          />
        )}
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={() => onCancel()}>
            Cancel
          </button>
          {extension && (
            <button
              type="button"
              className={hasPassword ? "secondary" : "primary"}
              disabled={busy}
              onClick={() => void switchToExtension()}
            >
              {hasPassword ? "Use MetaMask instead" : "Connect MetaMask"}
            </button>
          )}
          {hasPassword && (
            <button className="primary" disabled={busy}>
              {busy ? "Unlocking wallet..." : "Unlock"}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
