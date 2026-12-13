import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";
import { AuditGate } from "./AuditGate";
import { accountWallet } from "./accountWallet";
import { UnlockWallet } from "./components/UnlockWallet";
import { SignInOptions } from "./components/SignInOptions";
import { disconnectSigner } from "./injectedWallet.ts";
import { restoreWalletSigner } from "./walletSession.ts";
import { PasswordInput } from "./components/PasswordInput";
import { BrandMark } from "./components/BrandMark";
import { FieldError } from "./components/FieldError";
import { usernameIssue, passwordIssue, confirmationIssue } from "./credentialValidation";
import type { Hex } from "viem";
import { api, ApiError, type User } from "./api";
import { createAccount, signIn } from "./accountKeys";
import { chain, type EvmWallet } from "./chain";
import { Workspace } from "./Workspace";
import "./App.css";

function App() {
  const { pathname } = useLocation();
  const [session, setSession] = useState<{ user: User; wallet: EvmWallet } | null>(null);
  const version = useRef(0);
  const [restoring, setRestoring] = useState(true);
  type UnlockRequest = { resolve: (key: Hex) => void; reject: (cause: Error) => void };
  const pendingUnlock = useRef<UnlockRequest | null>(null);
  const [unlockRequest, setUnlockRequest] = useState<UnlockRequest | null>(null);
  const cancelUnlock = useCallback((reason = "Wallet unlock cancelled. Nothing was signed.") => {
    pendingUnlock.current?.reject(new Error(reason));
    pendingUnlock.current = null;
    setUnlockRequest(null);
  }, []);
  const openSession = useCallback((user: User, initialKey?: Hex) => {
    const current = ++version.current;
    const wallet = accountWallet(
      user.address,
      chain.id,
      () =>
        new Promise<Hex>((resolve, reject) => {
          const request = { resolve, reject };
          pendingUnlock.current = request;
          setUnlockRequest(request);
        }),
      () => version.current === current,
      initialKey,
    );
    setSession({ user, wallet });
  }, []);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [touched, setTouched] = useState({ username: false, password: false, confirmation: false });
  const [takenUsername, setTakenUsername] = useState("");
  const [loginError, setLoginError] = useState("");
  const usernameError =
    (touched.username ? usernameIssue(username) : "") ||
    (mode === "register" && takenUsername && takenUsername === username.trim().toLowerCase()
      ? "This username is already taken. Choose another username."
      : "");
  const passwordError =
    (touched.password ? passwordIssue(password, mode === "register") : "") || loginError;
  const confirmationError = touched.confirmation ? confirmationIssue(password, confirmation) : "";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const restore = useCallback(async () => {
    const current = version.current;
    let applied = false;
    setRestoring(true);
    setError("");
    try {
      const data = await api<{ user: User | null }>("/me");
      if (data.user) await restoreWalletSigner(data.user);
      if (current !== version.current) return;
      if (data.user) openSession(data.user);
      applied = true;
    } catch {
      if (current === version.current) setError("Could not restore your session. Try again.");
    } finally {
      if (applied || current === version.current) setRestoring(false);
    }
  }, [openSession]);
  useEffect(() => {
    let cancelled = false;
    const generation = version;
    const pending = pendingUnlock;
    queueMicrotask(() => {
      if (!cancelled) void restore();
    });
    return () => {
      cancelled = true;
      generation.current++;
      pending.current?.reject(new Error("Session closed."));
      pending.current = null;
    };
  }, [restore]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setLoginError("");
    setTouched({ username: true, password: true, confirmation: mode === "register" });
    const invalidField = [
      ["username", usernameIssue(username) || usernameError],
      ["password", passwordIssue(password, mode === "register")],
      ["confirmation", mode === "register" ? confirmationIssue(password, confirmation) : ""],
    ].find(([, issue]) => issue);
    if (invalidField) {
      document.getElementById(invalidField[0] ?? "")?.focus();
      return;
    }
    setBusy(true);
    try {
      const data =
        mode === "register"
          ? await createAccount(username, password)
          : await signIn(username, password);
      cancelUnlock();
      openSession(data.user, data.key);
      // The next time the form shows (after Sign out), it starts at Sign in, not Create account.
      setMode("login");
      setPassword("");
      setConfirmation("");
      setTouched({ username: false, password: false, confirmation: false });
      setTakenUsername("");
    } catch (cause) {
      if (mode === "register" && cause instanceof ApiError && cause.status === 409) {
        setTakenUsername(username.trim().toLowerCase());
        requestAnimationFrame(() => document.getElementById("username")?.focus());
      } else if (mode === "login" && cause instanceof ApiError && cause.status === 401) {
        setLoginError("Incorrect username or password.");
        requestAnimationFrame(() => document.getElementById("password")?.focus());
      } else
        setError(cause instanceof Error ? cause.message : "Could not sign in. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function signOut() {
    try {
      await api("/auth/logout", { method: "POST" });
      version.current++;
      cancelUnlock();
      disconnectSigner();
      setSession(null);
      setError("");
    } catch {
      setError("Could not sign out. Please try again.");
    }
  }
  const auditPath = pathname === "/audit" || pathname.startsWith("/audit/");
  if (auditPath && !session) return <AuditGate />;
  if (restoring || (!session && error === "Could not restore your session. Try again."))
    return (
      <main className="center-page">
        <div className="card auth-card">
          <span className="brand">
            <BrandMark />
            DFund
          </span>
          <p role={error ? "alert" : "status"}>{error || "Loading your workspace..."}</p>
          {!restoring && (
            <button className="primary" onClick={() => void restore()}>
              Try again
            </button>
          )}
        </div>
      </main>
    );
  if (session)
    return (
      <>
        <Workspace
          user={session.user}
          wallet={session.wallet}
          onLogout={() => {
            void signOut();
          }}
          onUserChange={(user) => setSession((current) => current && { ...current, user })}
        />
        {unlockRequest && (
          <UnlockWallet
            user={session.user}
            onCancel={cancelUnlock}
            onUnlock={(key) => {
              if (pendingUnlock.current !== unlockRequest) return;
              pendingUnlock.current = null;
              setUnlockRequest(null);
              unlockRequest.resolve(key);
            }}
          />
        )}
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
      </>
    );
  return (
    <main className="center-page">
      <form className="card auth-card" onSubmit={submit} noValidate>
        <span className="brand">
          <BrandMark />
          DFund
        </span>
        <h1>{mode === "login" ? "Sign in" : "Create account"}</h1>
        <label htmlFor="username">Username</label>
        <div className="credential-field">
          <input
            id="username"
            name="username"
            autoComplete="username"
            lang="en"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              setLoginError("");
            }}
            onBlur={() => setTouched((current) => ({ ...current, username: true }))}
            aria-invalid={Boolean(usernameError)}
            aria-describedby={usernameError ? "username-error" : undefined}
            pattern="[a-zA-Z0-9_]{3,30}"
            minLength={3}
            title="3-30 English letters, numbers or underscores"
            required
            disabled={busy}
          />
          {usernameError && <FieldError id="username-error" message={usernameError} />}
        </div>
        <label htmlFor="password">Password</label>
        <PasswordInput
          key={mode}
          id="password"
          name="password"
          error={passwordError}
          aria-describedby="password-requirements"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          lang="en"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          pattern={mode === "register" ? "[\u0020-\u007E]{8,128}" : undefined}
          title={
            mode === "register"
              ? "8-128 characters: English letters, numbers, spaces or symbols"
              : undefined
          }
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            setLoginError("");
          }}
          onBlur={() => setTouched((current) => ({ ...current, password: true }))}
          minLength={8}
          required
          disabled={busy}
        />
        {mode === "register" && (
          <>
            <label htmlFor="confirmation">Confirm password</label>
            <PasswordInput
              id="confirmation"
              name="confirmation"
              error={confirmationError}
              aria-describedby="password-requirements"
              autoComplete="new-password"
              lang="en"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              pattern="[\u0020-\u007E]{8,128}"
              title="8-128 characters: English letters, numbers, spaces or symbols"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              onBlur={() => setTouched((current) => ({ ...current, confirmation: true }))}
              minLength={8}
              required
              disabled={busy}
            />
            <small>Username: 3-30 characters (a-z, A-Z, 0-9, _).</small>
          </>
        )}
        <small id="password-requirements">Password: 8-128 characters.</small>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy
            ? mode === "login"
              ? "Unlocking wallet..."
              : "Securing your wallet..."
            : mode === "login"
              ? "Sign in"
              : "Create account"}
        </button>
        <button
          className="text-button"
          type="button"
          disabled={busy}
          onClick={() => {
            setMode(mode === "login" ? "register" : "login");
            setPassword("");
            setConfirmation("");
            setTouched({ username: false, password: false, confirmation: false });
            setTakenUsername("");
            setLoginError("");
            setError("");
          }}
        >
          {mode === "login" ? "Create an account" : "Already have an account? Sign in"}
        </button>
        <SignInOptions
          key={`wallet-${mode}`}
          mode={mode}
          disabled={busy}
          onSignedIn={(user, key) => {
            cancelUnlock();
            openSession(user, key);
          }}
        />
      </form>
    </main>
  );
}
export default App;
