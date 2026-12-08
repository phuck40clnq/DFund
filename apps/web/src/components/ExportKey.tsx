import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Hex } from "viem";
import { ApiError, type User } from "../api";
import { unlockKey } from "../accountKeys";
import { PasswordInput } from "./PasswordInput";

// A4 (docs/plan-1112/04-wallet-auth.md §6). The key lives only in this component's state: it is never
// sent, stored or logged, and it is dropped after 60 seconds or when the dialog closes.
const HIDE_AFTER_MS = 60_000;

export function ExportKey({ user, onClose }: { user: User; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [understood, setUnderstood] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [key, setKey] = useState<Hex | null>(null);
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => {
    if (!key) return;
    const timer = setTimeout(() => {
      setKey(null);
      setShown(false);
      setCopied(false);
    }, HIDE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [key]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !understood) return;
    setBusy(true);
    setError("");
    try {
      const opened = await unlockKey(user, password);
      setPassword("");
      setKey(opened);
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 401
          ? "Incorrect password. Try again."
          : cause instanceof Error
            ? cause.message
            : "Could not open the wallet.",
      );
    } finally {
      setBusy(false);
    }
  }
  const close = () => {
    setKey(null);
    onClose();
  };
  return (
    <dialog
      ref={dialog}
      className="card modal wallet-unlock"
      aria-labelledby="export-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <h2 id="export-title">Export private key</h2>
      <p className="notice error" role="note">
        Anyone with this key controls your wallet. DFund cannot take back a key once exported.
      </p>
      {user.keySeenByServer && (
        <p className="notice" role="note">
          The server has seen this account&apos;s key. Create a new account for real use.
        </p>
      )}
      {key ? (
        <div className="form-card">
          <label htmlFor="exported-key">Private key</label>
          <input
            id="exported-key"
            readOnly
            type={shown ? "text" : "password"}
            value={key}
            autoComplete="off"
            spellCheck={false}
          />
          <small>The key hides itself after 60 seconds.</small>
          {copied && <small>Copied. Other apps may be able to read the clipboard.</small>}
          <div className="modal-actions">
            <button
              type="button"
              className="secondary"
              onClick={() => {
                void navigator.clipboard.writeText(key).then(() => setCopied(true));
              }}
            >
              Copy
            </button>
            <button type="button" className="secondary" onClick={() => setShown(!shown)}>
              {shown ? "Hide" : "Show"}
            </button>
            <button type="button" className="primary" onClick={close}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <form className="form-card" onSubmit={submit} noValidate>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={understood}
              onChange={(event) => setUnderstood(event.target.checked)}
            />{" "}
            I understand
          </label>
          <label htmlFor="export-password">Password</label>
          <PasswordInput
            id="export-password"
            autoComplete="current-password"
            lang="en"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            disabled={busy || !understood}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" className="secondary" onClick={close}>
              Cancel
            </button>
            <button className="primary" disabled={busy || !understood || password.length < 8}>
              {busy ? "Unlocking wallet..." : "Show key"}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
