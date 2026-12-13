import { useEffect, useState, type FormEvent } from "react";
import { ApiError, type User } from "../api";
import {
  goTo,
  googleClientId,
  googleStep,
  heldGoogleToken,
  holdGoogleToken,
  leaveGoogleStep,
  linkGoogle,
} from "../googleSignIn.ts";
import { GoogleStepDialog } from "./GoogleSignIn";
import { PasswordInput } from "./PasswordInput";

/** SC-10 block (ADR-013 #4): link Google to a password account; the wallet address does not change. */
export function LinkGoogle({ user }: { user: User }) {
  const step = googleStep();
  const [clientId, setClientId] = useState<string | null>(null);
  // After Google's page load, a fresh page asks for the password (ADR-013 #8).
  const [idToken, setIdToken] = useState(() =>
    step === "finish" ? heldGoogleToken("link") : null,
  );
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [linked, setLinked] = useState("");
  useEffect(() => {
    let active = true;
    void googleClientId().then((id) => {
      if (active) setClientId(id);
    });
    return () => {
      active = false;
    };
  }, []);
  if (!clientId || !user.hasPassword) return null;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !idToken) return;
    setBusy(true);
    setError("");
    try {
      const result = await linkGoogle(user, password, idToken);
      leaveGoogleStep("/account");
      setLinked(result.email);
      setIdToken(null);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        setError("This Google account or this DFund account is already linked.");
        leaveGoogleStep("/account");
        setIdToken(null);
      } else if (cause instanceof ApiError && cause.status === 401)
        setError("Incorrect password, or the Google sign-in expired. Try again.");
      else setError(cause instanceof Error ? cause.message : "Could not link Google.");
    } finally {
      setPassword("");
      setBusy(false);
    }
  }
  return (
    <section className="card form-card" aria-labelledby="link-google-title">
      <h2 id="link-google-title">Google sign-in</h2>
      {linked ? (
        <p role="status">{`Linked to ${linked}. Your wallet password still unlocks your wallet.`}</p>
      ) : idToken ? (
        <form className="form-card" onSubmit={submit} noValidate>
          <p>Google confirmed your account. Enter your password to finish linking it.</p>
          <label htmlFor="link-google-password">Password</label>
          <PasswordInput
            id="link-google-password"
            autoComplete="current-password"
            value={password}
            disabled={busy}
            onChange={(event) => setPassword(event.target.value)}
          />
          <button className="primary" disabled={busy || password.length < 8}>
            {busy ? "Linking..." : "Link Google"}
          </button>
        </form>
      ) : (
        <>
          <p>Sign in with Google next time. Your password still unlocks your wallet.</p>
          <button type="button" className="secondary" onClick={() => goTo("/account?google=link")}>
            Link Google account
          </button>
        </>
      )}
      {step === "link" && (
        <GoogleStepDialog
          title="Link Google"
          clientId={clientId}
          back="/account"
          onToken={async (token) => {
            holdGoogleToken("link", token);
            goTo("/account?google=finish");
          }}
        />
      )}
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
