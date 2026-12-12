import { api, json, type User } from "./api";
import { deriveKeys } from "./walletCrypto";

// Google sign-in (A7, docs/plan-1112/adr/ADR-013-google-login.md). Google Identity Services gives an ID token
// that proves who signs in. It never unlocks the wallet: the wallet password still does (ADR-013 #1, #2).

type GoogleIdApi = {
  initialize(options: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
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
) {
  const id = await loadGoogle();
  id.initialize({
    client_id: clientId,
    callback: (response) => {
      if (response.credential) onToken(response.credential);
    },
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
  if (!user.username) throw new Error("Only accounts with a password can link Google.");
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
