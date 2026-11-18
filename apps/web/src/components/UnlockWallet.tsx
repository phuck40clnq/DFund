import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Hex } from "viem";
import { api, ApiError, json } from "../api";
import { passwordIssue } from "../credentialValidation";
import { PasswordInput } from "./PasswordInput";

export function UnlockWallet({
  onUnlock,
  onCancel,
}: {
  onUnlock: (key: Hex) => void;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [touched, setTouched] = useState(false);
  const [incorrectPassword, setIncorrectPassword] = useState("");
  const passwordError = (touched ? passwordIssue(password, false) : "") || incorrectPassword;
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setTouched(true);
    setIncorrectPassword("");
    if (passwordIssue(password, false)) {
      document.getElementById("unlock-password")?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await api<{ privateKey: Hex }>("/auth/unlock", {
        method: "POST",
        body: json({ password }),
      });
      setPassword("");
      onUnlock(result.privateKey);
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
        <p>Enter your password to sign.</p>
        <label htmlFor="unlock-password">Password</label>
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
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onCancel}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            {busy ? "Unlocking..." : "Unlock"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
