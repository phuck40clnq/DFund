import { api, json, ApiError, type User } from "./api";
import { chain, explorer } from "./chain";
import {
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
  if (cause instanceof ApiError && cause.status === 404)
    return "This MetaMask account has no DFund account yet.";
  if (cause instanceof ApiError && cause.status === 400)
    return "Verification expired. Please try again.";
  if (cause instanceof ApiError && cause.status === 401)
    return "MetaMask signed with another account. Please try again.";
  return cause instanceof Error ? cause.message : "Could not sign in with MetaMask.";
}

/** Signs a server challenge in MetaMask, then lets the same MetaMask sign everything in this session. */
export async function signInWithWallet(provider: Eip1193Provider): Promise<User> {
  const address = await requestAccount(provider);
  const { message } = await api<{ message: string }>("/auth/challenge", {
    method: "POST",
    body: json({ purpose: "login", address }),
  });
  const wallet = injectedWallet(provider, address, target);
  const signature = await provider
    .request({ method: "personal_sign", params: [stringToHex(message), address] })
    .catch((cause: unknown) => {
      const code =
        typeof cause === "object" && cause && "code" in cause ? Number(cause.code) : undefined;
      throw code === 4001
        ? new Error("You declined the signature in MetaMask. You are not signed in.")
        : cause;
    });
  const { user } = await api<{ user: User }>("/auth/verify", {
    method: "POST",
    body: json({ address, signature }),
  });
  connectSigner(wallet);
  return user;
}

/** A5: lets MetaMask sign for the signed-in account; refuses any other MetaMask account (§8.1). */
export async function connectExistingWallet(user: User) {
  const provider = injectedProvider();
  if (!provider) throw new Error("MetaMask was not found in this browser.");
  const address = await requestAccount(provider, user.address);
  await ensureChain(provider, target);
  connectSigner(injectedWallet(provider, address, target));
}

export const restoreWalletSigner = (user: User) =>
  restoreSigner(user, injectedProvider(), target).catch(() => undefined);
