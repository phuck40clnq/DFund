import { api, json, ApiError, type User } from "./api";
import { chain, explorer } from "./chain";
import {
  checkChallenge,
  connectSigner,
  ensureChain,
  injectedProvider,
  injectedWallet,
  requestAccount,
  restoreSigner,
  type Eip1193Provider,
  type TargetChain,
} from "./injectedWallet.ts";
import { stringToHex } from "viem";
import { isUsernameTaken, usernameTakenMessage } from "./credentialValidation";

// Sign-in with a MetaMask signature (A3, 04-wallet-auth.md §7.3). The server opens a session only for an
// address that already has a DFund account (R-69); the key stays in MetaMask.

export const target: TargetChain = {
  id: chain.id,
  name: chain.id === 31337 ? "DFund local demo" : chain.name,
  // Same RPC as chain.ts, resolved to an absolute URL because MetaMask stores it.
  rpcUrl: new URL(
    import.meta.env.VITE_RPC_URL ?? chain.rpcUrls.default.http[0],
    window.location.origin,
  ).href,
  explorer,
  nativeCurrency: chain.nativeCurrency,
};

export function walletProblem(cause: unknown): string {
  if (isUsernameTaken(cause)) return usernameTakenMessage;
  if (cause instanceof ApiError && cause.status === 404)
    return "This MetaMask account has no DFund account yet. Choose Create an account to make one.";
  if (cause instanceof ApiError && cause.status === 409)
    return "This MetaMask account already has a DFund account. Sign in with MetaMask instead.";
  if (cause instanceof ApiError && cause.status === 400)
    return "Verification expired. Please try again.";
  if (cause instanceof ApiError && cause.status === 401)
    return "MetaMask signed with another account. Please try again.";
  return cause instanceof Error ? cause.message : "Could not sign in with MetaMask.";
}

/** Gets a one-time challenge for `purpose` and has MetaMask sign it. */
async function signChallenge(
  provider: Eip1193Provider,
  purpose: "login" | "wallet-register",
  declined: string,
  username?: string,
) {
  const address = await requestAccount(provider);
  const { message } = await api<{ message: string }>("/auth/challenge", {
    method: "POST",
    body: json({ purpose, address, username }),
  });
  checkChallenge(message, { address, domain: window.location.host, chainId: target.id });
  const signature = await provider
    .request({ method: "personal_sign", params: [stringToHex(message), address] })
    .catch((cause: unknown) => {
      const code =
        typeof cause === "object" && cause && "code" in cause ? Number(cause.code) : undefined;
      throw code === 4001 ? new Error(declined) : cause;
    });
  return { address, signature };
}

/** Signs a server challenge in MetaMask, then lets the same MetaMask sign everything in this session. */
export async function signInWithWallet(provider: Eip1193Provider): Promise<User> {
  const signed = await signChallenge(
    provider,
    "login",
    "You declined the signature in MetaMask. You are not signed in.",
  );
  const { user } = await api<{ user: User }>("/auth/verify", {
    method: "POST",
    body: json(signed),
  });
  connectSigner(injectedWallet(provider, signed.address, target), provider);
  return user;
}

/** A6 (O12): an account without a password; MetaMask keeps the key, the server keeps no key box. */
export async function createWalletAccount(
  provider: Eip1193Provider,
  username: string,
  displayName: string,
): Promise<User> {
  const signed = await signChallenge(
    provider,
    "wallet-register",
    "You declined the signature in MetaMask. No account was created.",
    username,
  );
  const { user } = await api<{ user: User }>("/auth/register-wallet", {
    method: "POST",
    body: json({ ...signed, username, displayName }),
  });
  connectSigner(injectedWallet(provider, signed.address, target), provider);
  return user;
}

/** A5: lets MetaMask sign for the signed-in account; refuses any other MetaMask account (§8.1). */
export async function connectExistingWallet(user: User) {
  const provider = injectedProvider();
  if (!provider) throw new Error("MetaMask was not found in this browser.");
  const address = await requestAccount(provider, user.address);
  await ensureChain(provider, target);
  connectSigner(injectedWallet(provider, address, target), provider);
}

export const restoreWalletSigner = (user: User) =>
  restoreSigner(user, injectedProvider(), target).catch(() => undefined);
