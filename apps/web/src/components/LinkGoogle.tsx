import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, type User } from "../api";
import { googleClientId, linkGoogle, renderGoogleButton } from "../googleSignIn.ts";
import { PasswordInput } from "./PasswordInput";

/** SC-10 block (ADR-013 #4): link Google to a password account; the wallet address does not change. */
export function LinkGoogle({ user }: { user: User }) {
  const button = useRef<HTMLDivElement>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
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
  useEffect(() => {
    if (!clientId || !button.current || idToken || linked) return;
    renderGoogleButton(button.current, clientId, (token) => {
      setError("");
      setIdToken(token);
    }).catch((cause: unknown) =>
      setError(cause instanceof Error ? cause.message : "Google sign-in did not load."),
    );
  }, [clientId, idToken, linked]);
  if (!clientId || !user.username) return null;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !idToken) return;
    setBusy(true);
    setError("");
    try {
      const result = await linkGoogle(user, password, idToken);
      setLinked(result.email);
      setIdToken(null);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409)
        setError("This Google account or this DFund account is already linked.");
      else if (cause instanceof ApiError && cause.status === 401)
        setError("Incorrect password, or the Google sign-in expired. Try again.");
      else setError(cause instanceof Error ? cause.message : "Could not link Google.");
      setIdToken(null);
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
          <div ref={button} className="google-button" />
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
