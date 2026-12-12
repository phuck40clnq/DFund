import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import type { Hex } from "viem";
import { ApiError, type User } from "../api";
import { createAccount } from "../accountKeys";
import { confirmationIssue, passwordIssue, usernameIssue } from "../credentialValidation";
import {
  goTo,
  googleClientId,
  googleStep,
  heldGoogleToken,
  holdGoogleToken,
  leaveGoogleStep,
  renderGoogleButton,
  signInWithGoogle,
} from "../googleSignIn.ts";
import { PasswordInput } from "./PasswordInput";
import { FieldError } from "./FieldError";

/** Google's own button, alone in a modal, in a page load of its own (ADR-013 #8). */
export function GoogleStepDialog({
  title,
  clientId,
  back,
  onToken,
}: {
  title: string;
  clientId: string;
  back: string;
  onToken: (idToken: string) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(onToken);
  useEffect(() => {
    latest.current = onToken;
  });
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => {
    const element = button.current;
    if (!element) return;
    let current = true;
    element.replaceChildren();
    renderGoogleButton(
      element,
      clientId,
      (idToken) => {
        setError("");
        latest.current(idToken).catch((cause: unknown) => {
          setError(cause instanceof Error ? cause.message : "Google sign-in failed.");
          // Each try needs a fresh nonce.
          setAttempt((value) => value + 1);
        });
      },
      () => current,
    ).catch((cause: unknown) =>
      setError(cause instanceof Error ? cause.message : "Google sign-in did not load."),
    );
    return () => {
      current = false;
    };
  }, [clientId, attempt]);
  return createPortal(
    <dialog
      ref={dialog}
      className="card modal wallet-unlock google-step"
      aria-labelledby="google-step-title"
      onCancel={(event) => {
        event.preventDefault();
        goTo(back);
      }}
    >
      <div className="form-card">
        <h2 id="google-step-title">{title}</h2>
        <p>
          Google only confirms who you are. This page then reloads, and your wallet password is
          typed only after that reload.
        </p>
        <div ref={button} className="google-button" />
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={() => goTo(back)}>
            Back
          </button>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}

/** "Continue with Google" (A7, ADR-013). Hidden unless the server has GOOGLE_CLIENT_ID. */
export function GoogleSignIn({
  disabled = false,
  onSignedIn,
}: {
  disabled?: boolean;
  onSignedIn: (user: User, key?: Hex) => void;
}) {
  const step = googleStep();
  const [clientId, setClientId] = useState<string | null>(null);
  const [signUpToken, setSignUpToken] = useState(() =>
    step === "signup" ? heldGoogleToken("signup") : null,
  );
  useEffect(() => {
    let active = true;
    void googleClientId().then((id) => {
      if (active) setClientId(id);
    });
    return () => {
      active = false;
    };
  }, []);
  if (!clientId) return null;
  return (
    <>
      <button
        type="button"
        className="secondary google-start"
        disabled={disabled}
        onClick={() => goTo("/?google=signin")}
      >
        Continue with Google
      </button>
      {step === "signin" && (
        <GoogleStepDialog
          title="Continue with Google"
          clientId={clientId}
          back="/"
          onToken={async (idToken) => {
            try {
              await signInWithGoogle(idToken);
              // The session cookie is set; a fresh page without Google's script opens it.
              goTo("/");
            } catch (cause) {
              if (cause instanceof ApiError && cause.status === 404) {
                holdGoogleToken("signup", idToken);
                goTo("/?google=signup");
              } else if (cause instanceof ApiError && cause.status === 401)
                throw new Error("Google sign-in failed. Please try again.", { cause });
              else throw cause;
            }
          }}
        />
      )}
      {signUpToken &&
        createPortal(
          <GoogleSignUp
            idToken={signUpToken}
            onCancel={() => {
              leaveGoogleStep("/");
              setSignUpToken(null);
            }}
            onCreated={(user, key) => {
              leaveGoogleStep("/");
              setSignUpToken(null);
              onSignedIn(user, key);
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
