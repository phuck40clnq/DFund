import { getAddress, stringToHex, type Address } from "viem";
import { parseSiweMessage } from "viem/siwe";
import type { EvmWallet } from "./chain";

// A browser wallet extension such as MetaMask, through its EIP-1193 provider (04-wallet-auth.md §7.3, §8).
// The extension keeps its own key; DFund only asks it to sign, after the same checks as the in-tab key.

export type Eip1193Provider = {
  request(args: { method: string; params?: unknown }): Promise<unknown>;
  on?(event: string, handler: (payload: unknown) => void): void;
  removeListener?(event: string, handler: (payload: unknown) => void): void;
};
export type TargetChain = {
  id: number;
  name: string;
  rpcUrl: string;
  explorer: string | null;
  nativeCurrency: { name: string; symbol: string; decimals: number };
};

export const walletMismatch = "This MetaMask account is not this DFund account's wallet.";
export const declined = "You declined the signature in MetaMask. Nothing was signed.";
export const switchedNotice =
  "MetaMask switched to another account, so DFund stopped using it. Select this account's address in MetaMask and connect again.";
export const disconnectedNotice =
  "MetaMask disconnected or locked, so DFund stopped using it. Connect MetaMask again to sign with it.";

export function injectedProvider(): Eip1193Provider | undefined {
  const candidate = (globalThis as { ethereum?: Partial<Eip1193Provider> }).ethereum;
  return typeof candidate?.request === "function" ? (candidate as Eip1193Provider) : undefined;
}

const codeOf = (cause: unknown) =>
  typeof cause === "object" && cause && "code" in cause ? Number(cause.code) : undefined;

/** Turns the extension's "user rejected" (EIP-1193 code 4001) into a plain sentence. */
async function ask<T>(provider: Eip1193Provider, method: string, params?: unknown): Promise<T> {
  try {
    return (await provider.request(params === undefined ? { method } : { method, params })) as T;
  } catch (cause) {
    if (codeOf(cause) === 4001) throw new Error(declined, { cause });
    throw cause;
  }
}

/** Opens the extension's prompt; with `expected`, refuses any other selected account (§8.1 step 2). */
export async function requestAccount(
  provider: Eip1193Provider,
  expected?: string,
): Promise<Address> {
  const accounts = await ask<string[]>(provider, "eth_requestAccounts");
  const selected = Array.isArray(accounts) ? accounts[0] : undefined;
  if (!selected) throw new Error("MetaMask did not share an account.");
  if (expected && selected.toLowerCase() !== expected.toLowerCase())
    throw new Error(walletMismatch);
  return getAddress(selected);
}

/** Verify-before-sign for a server challenge (EIP-4361): this site, this chain, this wallet, still valid. */
export function checkChallenge(
  message: string,
  expected: { address: string; domain: string; chainId: number },
) {
  const fields = parseSiweMessage(message);
  let uriHost: string | undefined;
  try {
    uriHost = fields.uri ? new URL(fields.uri).host : undefined;
  } catch {
    uriHost = undefined;
  }
  if (fields.domain !== expected.domain || uriHost !== expected.domain)
    throw new Error("This sign-in message is for another site. Nothing was signed.");
  if (fields.chainId !== expected.chainId)
    throw new Error("This sign-in message is for another network. Nothing was signed.");
  if (fields.address?.toLowerCase() !== expected.address.toLowerCase())
    throw new Error(walletMismatch);
  if (!fields.expirationTime || fields.expirationTime.getTime() <= Date.now())
    throw new Error("Verification expired. Please try again.");
}

/** Puts the extension on the app's chain, adding the network if it does not know it (§8.1 step 3). */
export async function ensureChain(provider: Eip1193Provider, target: TargetChain) {
  const chainId = `0x${target.id.toString(16)}`;
  const onTarget = async () => Number(await ask<string>(provider, "eth_chainId")) === target.id;
  if (await onTarget()) return;
  try {
    await ask(provider, "wallet_switchEthereumChain", [{ chainId }]);
  } catch (cause) {
    if (codeOf(cause) !== 4902) throw cause;
    await ask(provider, "wallet_addEthereumChain", [
      {
        chainId,
        chainName: target.name,
        nativeCurrency: target.nativeCurrency,
        rpcUrls: [target.rpcUrl],
        ...(target.explorer ? { blockExplorerUrls: [target.explorer] } : {}),
      },
    ]);
    // MetaMask offers to switch right after adding; other wallets may not.
    if (!(await onTarget())) await ask(provider, "wallet_switchEthereumChain", [{ chainId }]);
  }
  if (!(await onTarget())) throw new Error(`Switch MetaMask to ${target.name} and try again.`);
}

/** An EvmWallet that signs in the extension; every signature first checks the account and the chain. */
export function injectedWallet(
  provider: Eip1193Provider,
  address: string,
  target: TargetChain,
): EvmWallet {
  const checked = getAddress(address);
  const ready = async () => {
    let accounts = await ask<string[]>(provider, "eth_accounts");
    // A locked extension lists no account; asking again opens its unlock prompt.
    if (!accounts?.length) accounts = await ask<string[]>(provider, "eth_requestAccounts");
    if (accounts?.[0]?.toLowerCase() !== checked.toLowerCase()) throw new Error(walletMismatch);
    await ensureChain(provider, target);
    return provider;
  };
  return {
    address: checked,
    chainId: `eip155:${target.id}`,
    switchChain: async () => ensureChain(provider, target),
    getEthereumProvider: ready,
    sign: async (message) => {
      await ready();
      return ask<string>(provider, "personal_sign", [stringToHex(message), checked]);
    },
  };
}

// The extension chosen to sign for the open session. Only its address is remembered across reloads.
const preferenceKey = "dfund.signer";
let active: EvmWallet | undefined;
const listeners = new Set<() => void>();
function storage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

let notice: { address: string; message: string } | undefined;
let detach: (() => void) | undefined;
const notify = () => listeners.forEach((listener) => listener());

/** Stops using the extension after it left the signed-in account, and keeps a notice for the UI. */
function drop(wallet: EvmWallet, message: string) {
  if (active !== wallet) return;
  detach?.();
  detach = undefined;
  active = undefined;
  storage()?.removeItem(preferenceKey);
  notice = { address: wallet.address.toLowerCase(), message };
  notify();
}

/** Watches the extension: a switched, locked or disconnected account is dropped at once (§8.1). */
function watch(wallet: EvmWallet, provider: Eip1193Provider) {
  if (!provider.on || !provider.removeListener) return undefined;
  const check = (accounts: unknown) => {
    const first = Array.isArray(accounts) ? accounts[0] : undefined;
    if (typeof first !== "string") drop(wallet, disconnectedNotice);
    else if (first.toLowerCase() !== wallet.address.toLowerCase()) drop(wallet, switchedNotice);
  };
  const onChain = () =>
    void ask<string[]>(provider, "eth_accounts").then(check, () =>
      drop(wallet, disconnectedNotice),
    );
  provider.on("accountsChanged", check);
  provider.on("chainChanged", onChain);
  return () => {
    provider.removeListener?.("accountsChanged", check);
    provider.removeListener?.("chainChanged", onChain);
  };
}

export function connectSigner(wallet: EvmWallet, provider?: Eip1193Provider) {
  detach?.();
  active = wallet;
  notice = undefined;
  detach = provider ? watch(wallet, provider) : undefined;
  storage()?.setItem(preferenceKey, wallet.address.toLowerCase());
  notify();
}
export function disconnectSigner() {
  detach?.();
  detach = undefined;
  active = undefined;
  notice = undefined;
  storage()?.removeItem(preferenceKey);
  notify();
}
/** Why the extension stopped signing for `address`, or "" if it did not. */
export function signerNotice(address: string): string {
  return notice?.address === address.toLowerCase() ? notice.message : "";
}
/** The extension wallet signing for `address`, if one is connected for exactly that address. */
export function activeSigner(address: string): EvmWallet | undefined {
  return active?.address.toLowerCase() === address.toLowerCase() ? active : undefined;
}
export function subscribeSigner(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** After a reload: reconnect without any prompt, only if the extension already shares this account. */
export async function restoreSigner(
  user: { address: string; username?: string | null },
  provider: Eip1193Provider | undefined,
  target: TargetChain,
) {
  const chosen = storage()?.getItem(preferenceKey) === user.address.toLowerCase();
  if (!provider || (!chosen && user.username)) return;
  const accounts = await ask<string[]>(provider, "eth_accounts").catch(() => []);
  if (accounts?.[0]?.toLowerCase() === user.address.toLowerCase())
    connectSigner(injectedWallet(provider, user.address, target), provider);
}
