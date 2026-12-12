import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import type { Hex } from "viem";
import { ApiError, type User } from "../api";
import { createAccount } from "../accountKeys";
import { confirmationIssue, passwordIssue, usernameIssue } from "../credentialValidation";
import { googleClientId, renderGoogleButton, signInWithGoogle } from "../googleSignIn.ts";
import { PasswordInput } from "./PasswordInput";
import { FieldError } from "./FieldError";

/** "Continue with Google" (A7, ADR-013). Hidden unless the server has GOOGLE_CLIENT_ID. */
export function GoogleSignIn({
  disabled = false,
  onSignedIn,
}: {
  disabled?: boolean;
  onSignedIn: (user: User, key?: Hex) => void;
}) {
  const button = useRef<HTMLDivElement>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [signUpToken, setSignUpToken] = useState<string | null>(null);
  const latest = useRef(onSignedIn);
  useEffect(() => {
    latest.current = onSignedIn;
  });
  useEffect(() => {
    let active = true;
    void googleClientId().then((id) => {
      if (active) setClientId(id);
    });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!clientId || !button.current) return;
    renderGoogleButton(button.current, clientId, (idToken) => {
      setError("");
      signInWithGoogle(idToken)
        .then((user) => latest.current(user))
        .catch((cause: unknown) => {
          if (cause instanceof ApiError && cause.status === 404) setSignUpToken(idToken);
          else if (cause instanceof ApiError && cause.status === 401)
            setError("Google sign-in failed. Please try again.");
          else setError(cause instanceof Error ? cause.message : "Google sign-in failed.");
        });
    }).catch((cause: unknown) =>
      setError(cause instanceof Error ? cause.message : "Google sign-in did not load."),
    );
  }, [clientId]);
  if (!clientId) return null;
  return (
    <>
      <div
        ref={button}
        className="google-button"
        aria-disabled={disabled}
        style={disabled ? { pointerEvents: "none", opacity: 0.6 } : undefined}
      />
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {signUpToken &&
        createPortal(
          <GoogleSignUp
            idToken={signUpToken}
            onCancel={() => setSignUpToken(null)}
            onCreated={(user, key) => {
              setSignUpToken(null);
              latest.current(user, key);
            }}
          />,
          document.body,
        )}
    </>
  );
}

/** First Google sign-in: choose a username and a wallet password; the key is made and locked here (§3). */
function GoogleSignUp({
  idToken,
  onCancel,
  onCreated,
}: {
  idToken: string;
  onCancel: () => void;
  onCreated: (user: User, key: Hex) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  const issues = {
    username: touched ? usernameIssue(username) : "",
    password: touched ? passwordIssue(password, true) : "",
    confirmation: touched ? confirmationIssue(password, confirmation) : "",
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    // This form is portaled out of the sign-in form; keep its submit from reaching that form.
    event.stopPropagation();
    if (busy) return;
    setTouched(true);
    if (
      usernameIssue(username) ||
      passwordIssue(password, true) ||
      confirmationIssue(password, confirmation)
    )
      return;
    setBusy(true);
    setError("");
    try {
      const { user, key } = await createAccount(username, password, idToken);
      setPassword("");
      setConfirmation("");
      onCreated(user, key);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409)
        setError("This username is already taken. Choose another username.");
      else if (cause instanceof ApiError && cause.status === 401)
        setError("Google sign-in expired. Cancel and continue with Google again.");
      else setError(cause instanceof Error ? cause.message : "Could not create the account.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="card modal wallet-unlock"
      aria-labelledby="google-signup-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <form className="form-card" onSubmit={submit} noValidate>
        <h2 id="google-signup-title">Create your DFund account</h2>
        <p>
          Google lets you sign in. Your wallet password locks your wallet key in this browser. DFund
          never sees it and cannot reset it. Use 12 or more characters.
        </p>
        <label htmlFor="google-username">Username</label>
        <div className="credential-field">
          <input
            id="google-username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            disabled={busy}
            aria-invalid={Boolean(issues.username)}
            onChange={(event) => setUsername(event.target.value)}
          />
          {issues.username && <FieldError id="google-username-error" message={issues.username} />}
        </div>
        <label htmlFor="google-password">Wallet password</label>
        <PasswordInput
          id="google-password"
          autoComplete="new-password"
          error={issues.password}
          value={password}
          disabled={busy}
          onChange={(event) => setPassword(event.target.value)}
        />
        <label htmlFor="google-confirmation">Confirm wallet password</label>
        <PasswordInput
          id="google-confirmation"
          autoComplete="new-password"
          error={issues.confirmation}
          value={confirmation}
          disabled={busy}
          onChange={(event) => setConfirmation(event.target.value)}
        />
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="secondary" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            {busy ? "Securing your wallet..." : "Create account"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
