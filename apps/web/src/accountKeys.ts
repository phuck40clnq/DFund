import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { Hex } from "viem";
import { api, json, type User } from "./api";
import { deriveKeys, newSalt, openWallet, sealWallet, type WalletBox } from "./walletCrypto";
import { noteKeyUse } from "./pageIsolation.ts";

// Browser side of docs/plan-1112/04-wallet-auth.md §3–§5. The key and the password never leave this page:
// the server gets the signature, the salt, the locked box and the first half of the scrypt output.

export const walletOpenError = "Could not open this account's wallet.";

/** §3: create the key here, prove it with a signature, lock it, then register. */
export async function createAccount(
  username: string,
  password: string,
  googleIdToken?: string,
): Promise<{ user: User; key: Hex }> {
  noteKeyUse();
  const key = generatePrivateKey();
  const account = privateKeyToAccount(key);
  const challenge = await api<{ message: string }>("/auth/challenge", {
    method: "POST",
    body: json({ purpose: "register", username, address: account.address }),
  });
  const signature = await account.signMessage({ message: challenge.message });
  const salt = newSalt();
  const keys = await deriveKeys(password, salt);
  const wallet = sealWallet(key, account.address, keys.encKey);
  // Never register a box this page could not open again.
  if (openWallet(wallet, account.address, keys.encKey) !== key) throw new Error(walletOpenError);
  const { user } = await api<{ user: User }>("/auth/register", {
    method: "POST",
    body: json({
      username,
      address: account.address,
      salt,
      authKey: keys.authKey,
      wallet,
      signature,
      // ADR-013: links the Google account that started this sign-up; it never touches the key.
      ...(googleIdToken ? { googleIdToken } : {}),
    }),
  });
  return { user, key };
}

async function keysFor(username: string, password: string) {
  const { salt } = await api<{ salt: string }>("/auth/salt", {
    method: "POST",
    body: json({ username }),
  });
  return deriveKeys(password, salt);
}

/** §4: sign in and open the box. If the box does not open, the new session is closed again. */
export async function signIn(
  username: string,
  password: string,
): Promise<{ user: User; key: Hex }> {
  noteKeyUse();
  const keys = await keysFor(username, password);
  const { user, wallet } = await api<{ user: User; wallet: WalletBox }>("/auth/login", {
    method: "POST",
    body: json({ username, authKey: keys.authKey }),
  });
  try {
    return { user, key: openWallet(wallet, user.address, keys.encKey) };
  } catch {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    throw new Error(walletOpenError);
  }
}

/** §5: the password again, for a session restored from its cookie. */
export async function unlockKey(user: User, password: string): Promise<Hex> {
  noteKeyUse();
  if (!user.hasPassword || !user.username)
    throw new Error("This account has no password. Sign in again.");
  const keys = await keysFor(user.username, password);
  const { wallet } = await api<{ wallet: WalletBox }>("/auth/unlock", {
    method: "POST",
    body: json({ authKey: keys.authKey }),
  });
  return openWallet(wallet, user.address, keys.encKey);
}
