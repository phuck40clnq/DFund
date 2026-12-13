import { api, json, type User } from "./api";
import { deriveKeys } from "./walletCrypto";
import { noteGoogleLoad, noteKeyUse } from "./pageIsolation.ts";

// Google sign-in (A7, docs/plan-1112/adr/ADR-013-google-login.md). Google Identity Services gives an ID token
// that proves who signs in. It never unlocks the wallet: the wallet password still does (ADR-013 #1, #2).
// Google's script runs only in its own page load (?google=signin|link); the password is typed after a reload (#8).

type GoogleIdApi = {
  initialize(options: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
    nonce?: string;
    ux_mode?: "popup";
    auto_select?: boolean;
  }): void;
  renderButton(element: HTMLElement, options: Record<string, unknown>): void;
};
type GoogleWindow = { google?: { accounts?: { id?: GoogleIdApi } } };

let config: Promise<string | null> | undefined;
/** The public OAuth client ID from the server; null hides every Google button. */
export function googleClientId(): Promise<string | null> {
  config ??= api<{ googleClientId: string | null }>("/auth/config")
    .then((result) => result.googleClientId)
    .catch(() => {
      config = undefined;
      return null;
    });
  return config;
}

let script: Promise<GoogleIdApi> | undefined;
function loadGoogle(): Promise<GoogleIdApi> {
  noteGoogleLoad();
  script ??= new Promise<GoogleIdApi>((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = "https://accounts.google.com/gsi/client";
    tag.async = true;
    tag.onload = () => {
      const id = (window as GoogleWindow).google?.accounts?.id;
      if (id) resolve(id);
      else reject(new Error("Google sign-in did not load."));
    };
    tag.onerror = () => {
      script = undefined;
      reject(new Error("Google sign-in did not load. Check your connection."));
    };
    document.head.append(tag);
  });
  return script;
}

/** Draws Google's own button in `element`; `onToken` receives the ID token after the user picks an account. */
export async function renderGoogleButton(
  element: HTMLElement,
  clientId: string,
  onToken: (idToken: string) => void,
  isCurrent: () => boolean = () => true,
) {
  const id = await loadGoogle();
  // A one-use server nonce goes into the ID token, so a stolen token cannot be replayed (ADR-013 #9).
  const { nonce } = await api<{ nonce: string }>("/auth/google/nonce", { method: "POST" });
  if (!isCurrent()) return;
  id.initialize({
    client_id: clientId,
    callback: (response) => {
      if (response.credential) onToken(response.credential);
    },
    nonce,
    ux_mode: "popup",
    auto_select: false,
  });
  id.renderButton(element, {
    type: "standard",
    theme: "outline",
    size: "large",
    text: "continue_with",
    width: Math.min(Math.max(element.clientWidth, 200), 400),
  });
}

/** Opens a session for the DFund account linked to this Google account; 404 when there is none. */
export async function signInWithGoogle(idToken: string): Promise<User> {
  return (await api<{ user: User }>("/auth/google", { method: "POST", body: json({ idToken }) }))
    .user;
}

/** Links Google to the signed-in password account; needs the password again, like unlocking. */
export async function linkGoogle(user: User, password: string, idToken: string) {
  if (!user.hasPassword || !user.username)
    throw new Error("Only accounts with a password can link Google.");
  noteKeyUse();
  const { salt } = await api<{ salt: string }>("/auth/salt", {
    method: "POST",
    body: json({ username: user.username }),
  });
  const { authKey } = await deriveKeys(password, salt);
  return api<{ ok: true; email: string }>("/auth/google/link", {
    method: "POST",
    body: json({ idToken, authKey }),
  });
}

// Which Google step this page load is for; each step is its own page load (ADR-013 #8).
export type GoogleStep = "signin" | "signup" | "link" | "finish";
export function googleStep(): GoogleStep | null {
  const step = new URLSearchParams(window.location.search).get("google");
  return step === "signin" || step === "signup" || step === "link" || step === "finish"
    ? step
    : null;
}
/** Full page load, never a client-side route: Google's script must not outlive its step. */
export function goTo(path: string) {
  window.location.assign(path);
}

// The ID token crosses the reload in sessionStorage; it is one-use (server nonce) and dropped once used.
const heldKey = "dfund.google";
export function holdGoogleToken(purpose: "signup" | "link", idToken: string) {
  sessionStorage.setItem(heldKey, JSON.stringify({ purpose, idToken }));
}
export function heldGoogleToken(purpose: "signup" | "link"): string | null {
  try {
    const held = JSON.parse(sessionStorage.getItem(heldKey) ?? "null") as {
      purpose?: string;
      idToken?: unknown;
    } | null;
    return held?.purpose === purpose && typeof held.idToken === "string" ? held.idToken : null;
  } catch {
    return null;
  }
}
/** Forgets the held token and takes the step out of the address bar, without a reload. */
export function leaveGoogleStep(path: string) {
  sessionStorage.removeItem(heldKey);
  window.history.replaceState(window.history.state, "", path);
}
