import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { recoverMessageAddress } from "viem";
import { foundry } from "viem/chains";
import { createSiweMessage } from "viem/siwe";
import {
  activeSigner,
  checkChallenge,
  connectSigner,
  disconnectSigner,
  ensureChain,
  injectedWallet,
  requestAccount,
  restoreSigner,
  signerNotice,
  subscribeSigner,
  walletMismatch,
} from "../src/injectedWallet.ts";
import { accountWallet } from "../src/accountWallet.ts";

// A stand-in for the page's localStorage, so the remembered signer can be checked.
const stored = new Map();
globalThis.localStorage = {
  getItem: (k) => (stored.has(k) ? stored.get(k) : null),
  setItem: (k, v) => void stored.set(k, String(v)),
  removeItem: (k) => void stored.delete(k),
};

const target = {
  id: foundry.id,
  name: "Local demo",
  rpcUrl: "http://127.0.0.1:8545",
  explorer: null,
  nativeCurrency: foundry.nativeCurrency,
};

/** A MetaMask stand-in: an EIP-1193 provider backed by a local viem account. */
function mockProvider(key = generatePrivateKey(), { chainId = 1, locked = false } = {}) {
  const account = privateKeyToAccount(key);
  const state = { chainId, known: new Set([1]), locked, calls: [], account, handlers: {} };
  // EIP-1193 events, as MetaMask emits them when the user switches account or network.
  state.on = (event, handler) => (state.handlers[event] ??= new Set()).add(handler);
  state.removeListener = (event, handler) => state.handlers[event]?.delete(handler);
  state.emit = (event, payload) => state.handlers[event]?.forEach((handler) => handler(payload));
  state.listening = () => Object.values(state.handlers).reduce((n, set) => n + set.size, 0);
  const fail = (code, message) => Object.assign(new Error(message), { code });
  state.request = async ({ method, params }) => {
    state.calls.push(method);
    switch (method) {
      case "eth_accounts":
        return state.locked ? [] : [state.account.address];
      case "eth_requestAccounts":
        state.locked = false;
        return [state.account.address];
      case "eth_chainId":
        return `0x${state.chainId.toString(16)}`;
      case "wallet_switchEthereumChain": {
        const id = parseInt(params[0].chainId, 16);
        if (!state.known.has(id)) throw fail(4902, "Unrecognized chain");
        state.chainId = id;
        return null;
      }
      case "wallet_addEthereumChain":
        state.added = params[0];
        state.known.add(parseInt(params[0].chainId, 16));
        return null;
      case "personal_sign":
        if (state.reject) throw fail(4001, "User rejected the request.");
        if (params[1].toLowerCase() !== state.account.address.toLowerCase())
          throw fail(4100, "Unauthorized");
        return state.account.signMessage({ message: { raw: params[0] } });
      default:
        throw fail(4200, `Unsupported ${method}`);
    }
  };
  return state;
}

beforeEach(() => disconnectSigner());

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const switchedNotice = /MetaMask switched to another account, so DFund stopped using it/;
const disconnectedNotice = /MetaMask disconnected or locked, so DFund stopped using it/;

test("requestAccount refuses an extension account that is not the DFund account", async () => {
  const provider = mockProvider();
  const other = privateKeyToAccount(generatePrivateKey()).address;
  await assert.rejects(requestAccount(provider, other), { message: walletMismatch });
  const empty = { request: async () => [] };
  await assert.rejects(requestAccount(empty), /did not share an account/);
  assert.equal(await requestAccount(provider), provider.account.address);
  assert.equal(
    await requestAccount(provider, provider.account.address.toLowerCase()),
    provider.account.address,
  );
});

test("ensureChain switches, adds an unknown network once, and refuses when it stays wrong", async () => {
  const unknown = mockProvider();
  await ensureChain(unknown, target);
  assert.equal(unknown.chainId, 31337);
  assert.deepEqual(unknown.added.rpcUrls, ["http://127.0.0.1:8545"]);
  assert.equal(unknown.added.chainId, "0x7a69");
  assert.equal(unknown.added.blockExplorerUrls, undefined);

  const ready = mockProvider(undefined, { chainId: 31337 });
  await ensureChain(ready, target);
  assert.ok(!ready.calls.includes("wallet_switchEthereumChain"));

  const declined = mockProvider();
  declined.known.add(31337);
  const request = declined.request;
  declined.request = async (args) => {
    if (args.method === "wallet_switchEthereumChain")
      throw Object.assign(new Error("User rejected"), { code: 4001 });
    return request(args);
  };
  await assert.rejects(ensureChain(declined, target), /declined/);

  const stuck = mockProvider();
  stuck.known.add(31337);
  const stuckRequest = stuck.request;
  stuck.request = async (args) =>
    args.method === "wallet_switchEthereumChain" ? null : stuckRequest(args);
  await assert.rejects(ensureChain(stuck, target), /Switch MetaMask to Local demo/);
});

test("the extension wallet signs only as the DFund address, on the app's chain", async () => {
  const provider = mockProvider();
  const wallet = injectedWallet(provider, provider.account.address, target);
  assert.equal(wallet.getAccount, undefined, "send() must take the provider path");
  assert.equal(wallet.localAccount, undefined);
  assert.equal(wallet.chainId, "eip155:31337");
  const signature = await wallet.sign("hello DFund");
  assert.equal(
    await recoverMessageAddress({ message: "hello DFund", signature }),
    provider.account.address,
  );
  assert.equal(await wallet.getEthereumProvider(), provider);
  assert.equal(provider.chainId, 31337);

  provider.account = privateKeyToAccount(generatePrivateKey());
  await assert.rejects(wallet.sign("switched account"), { message: walletMismatch });
  await assert.rejects(wallet.getEthereumProvider(), { message: walletMismatch });
});

test("a declined signature says so, and a locked extension is asked to unlock", async () => {
  const provider = mockProvider(undefined, { chainId: 31337, locked: true });
  const wallet = injectedWallet(provider, provider.account.address, target);
  provider.reject = true;
  await assert.rejects(wallet.sign("x"), /You declined the signature in MetaMask/);
  assert.ok(provider.calls.includes("eth_requestAccounts"));
});

test("the session wallet signs with the connected extension, and only for its own address", async () => {
  const key = generatePrivateKey();
  const provider = mockProvider(key, { chainId: 31337 });
  let unlocks = 0;
  const wallet = accountWallet(
    provider.account.address,
    31337,
    async () => {
      unlocks++;
      return key;
    },
    () => true,
  );
  assert.equal(typeof wallet.getAccount, "function");
  connectSigner(injectedWallet(provider, provider.account.address, target));
  assert.equal(wallet.getAccount, undefined, "the in-tab key is not used while MetaMask signs");
  assert.equal(await wallet.getEthereumProvider(), provider);
  const signature = await wallet.sign("via extension");
  assert.equal(
    await recoverMessageAddress({ message: "via extension", signature }),
    provider.account.address,
  );
  assert.equal(unlocks, 0);

  const stranger = mockProvider(undefined, { chainId: 31337 });
  connectSigner(injectedWallet(stranger, stranger.account.address, target));
  assert.equal(activeSigner(provider.account.address), undefined);
  assert.equal(typeof wallet.getAccount, "function", "another address never signs for this one");

  disconnectSigner();
  await wallet.sign("in tab again");
  assert.equal(unlocks, 1);
});

test("a closed session refuses to sign through the extension", async () => {
  const provider = mockProvider(undefined, { chainId: 31337 });
  let current = true;
  const wallet = accountWallet(
    provider.account.address,
    31337,
    async () => generatePrivateKey(),
    () => current,
  );
  connectSigner(injectedWallet(provider, provider.account.address, target));
  current = false;
  await assert.rejects(wallet.sign("late"), /Sign in again/);
  await assert.rejects(wallet.getEthereumProvider(), /Sign in again/);
});

test("restoring a session reconnects silently, never with a prompt", async () => {
  const provider = mockProvider(undefined, { chainId: 31337 });
  const user = { address: provider.account.address, username: "pw_user", hasPassword: true };
  // A password account that never chose MetaMask keeps the password unlock.
  await restoreSigner(user, provider, target);
  assert.equal(activeSigner(user.address), undefined);
  // An account without a password can only sign with the extension, with or without a username (A6).
  for (const username of ["mm_user", null]) {
    await restoreSigner({ ...user, username, hasPassword: false }, provider, target);
    assert.ok(activeSigner(user.address), String(username));
    disconnectSigner();
  }
  // Locked extension: nothing happens until the user signs, and no prompt opens on page load.
  provider.locked = true;
  await restoreSigner({ ...user, hasPassword: false }, provider, target);
  assert.equal(activeSigner(user.address), undefined);
  assert.ok(!provider.calls.includes("eth_requestAccounts"));
  // No extension at all.
  await restoreSigner({ ...user, hasPassword: false }, undefined, target);
  assert.equal(activeSigner(user.address), undefined);
});

test("switching MetaMask to another account stops it signing, clears the choice and says why", async () => {
  const provider = mockProvider(undefined, { chainId: 31337 });
  const address = provider.account.address;
  let changes = 0;
  const stop = subscribeSigner(() => changes++);
  connectSigner(injectedWallet(provider, address, target), provider);
  assert.equal(stored.get("dfund.signer"), address.toLowerCase());
  assert.equal(signerNotice(address), "");
  assert.ok(provider.listening() > 0, "listens to the extension's events");

  // The same account (any letter case) is not a switch.
  provider.emit("accountsChanged", [address.toLowerCase()]);
  await settle();
  assert.ok(activeSigner(address));

  const other = privateKeyToAccount(generatePrivateKey());
  provider.account = other;
  changes = 0;
  provider.emit("accountsChanged", [other.address]);
  await settle();
  assert.equal(activeSigner(address), undefined);
  assert.equal(activeSigner(other.address), undefined, "never signs as the new account either");
  assert.equal(stored.has("dfund.signer"), false);
  assert.match(signerNotice(address), switchedNotice);
  assert.equal(signerNotice(other.address), "", "the notice belongs to the signed-in address");
  assert.ok(changes > 0, "the UI is told");
  assert.equal(provider.listening(), 0, "stops listening once dropped");
  stop();
});

test("a disconnected or locked MetaMask (no accounts) stops it signing", async () => {
  const provider = mockProvider(undefined, { chainId: 31337 });
  const address = provider.account.address;
  connectSigner(injectedWallet(provider, address, target), provider);
  provider.emit("accountsChanged", []);
  await settle();
  assert.equal(activeSigner(address), undefined);
  assert.equal(stored.has("dfund.signer"), false);
  assert.match(signerNotice(address), disconnectedNotice);
});

test("a network change keeps the same account, and catches an account switch it reveals", async () => {
  const provider = mockProvider(undefined, { chainId: 31337 });
  const address = provider.account.address;
  connectSigner(injectedWallet(provider, address, target), provider);
  provider.chainId = 1;
  provider.emit("chainChanged", "0x1");
  await settle();
  assert.ok(
    activeSigner(address),
    "same account on another chain: the next signature switches back",
  );
  assert.equal(signerNotice(address), "");

  provider.account = privateKeyToAccount(generatePrivateKey());
  provider.emit("chainChanged", "0x7a69");
  await settle();
  assert.equal(activeSigner(address), undefined);
  assert.match(signerNotice(address), switchedNotice);

  connectSigner(injectedWallet(provider, address, target), provider);
  provider.locked = true;
  provider.emit("chainChanged", "0x1");
  await settle();
  assert.equal(activeSigner(address), undefined);
  assert.match(signerNotice(address), disconnectedNotice);
});

test("after a switch the session wallet falls back to the password key, never the new MetaMask account", async () => {
  const key = generatePrivateKey();
  const provider = mockProvider(key, { chainId: 31337 });
  const address = provider.account.address;
  let unlocks = 0;
  const wallet = accountWallet(
    address,
    31337,
    async () => {
      unlocks++;
      return key;
    },
    () => true,
  );
  connectSigner(injectedWallet(provider, address, target), provider);
  provider.account = privateKeyToAccount(generatePrivateKey());
  provider.emit("accountsChanged", [provider.account.address]);
  await settle();
  provider.calls.length = 0;
  const signature = await wallet.sign("after switch");
  assert.equal(await recoverMessageAddress({ message: "after switch", signature }), address);
  assert.equal(unlocks, 1);
  assert.ok(!provider.calls.includes("personal_sign"), "MetaMask was not asked to sign");
});

test("connecting again, or stopping by hand, clears the notice and old listeners", async () => {
  const provider = mockProvider(undefined, { chainId: 31337 });
  const address = provider.account.address;
  connectSigner(injectedWallet(provider, address, target), provider);
  provider.emit("accountsChanged", []);
  await settle();
  assert.match(signerNotice(address), disconnectedNotice);
  connectSigner(injectedWallet(provider, address, target), provider);
  assert.equal(signerNotice(address), "");
  assert.equal(stored.get("dfund.signer"), address.toLowerCase());
  connectSigner(injectedWallet(provider, address, target), provider);
  assert.equal(provider.listening(), 2, "one accountsChanged and one chainChanged listener");

  provider.emit("accountsChanged", []);
  await settle();
  disconnectSigner();
  assert.equal(signerNotice(address), "");
  assert.equal(provider.listening(), 0);
});

test("a restored session also watches for account switches", async () => {
  const provider = mockProvider(undefined, { chainId: 31337 });
  const user = { address: provider.account.address, username: "mm_user", hasPassword: false };
  await restoreSigner(user, provider, target);
  assert.ok(activeSigner(user.address));
  provider.emit("accountsChanged", []);
  await settle();
  assert.equal(activeSigner(user.address), undefined);
  assert.match(signerNotice(user.address), disconnectedNotice);
});

test("before MetaMask signs a server challenge, it must name this site, this chain and this wallet", () => {
  const address = privateKeyToAccount(generatePrivateKey()).address;
  const now = new Date();
  const message = (fields = {}) =>
    createSiweMessage({
      domain: "127.0.0.1:5173",
      uri: "http://127.0.0.1:5173",
      address,
      statement: "Sign in to DFund",
      version: "1",
      chainId: 31337,
      nonce: "0123456789abcdef0123456789abcdef",
      issuedAt: now,
      expirationTime: new Date(now.getTime() + 300_000),
      ...fields,
    });
  const expected = { address, domain: "127.0.0.1:5173", chainId: 31337 };
  assert.doesNotThrow(() => checkChallenge(message(), expected));
  assert.doesNotThrow(() =>
    checkChallenge(message(), { ...expected, address: address.toLowerCase() }),
  );
  assert.throws(
    () => checkChallenge(message({ domain: "evil.example" }), expected),
    /another site/,
  );
  assert.throws(
    () => checkChallenge(message({ uri: "https://evil.example" }), expected),
    /another site/,
  );
  assert.throws(() => checkChallenge(message({ chainId: 1 }), expected), /another network/);
  const stranger = privateKeyToAccount(generatePrivateKey()).address;
  assert.throws(() => checkChallenge(message({ address: stranger }), expected), {
    message: walletMismatch,
  });
  assert.throws(
    () => checkChallenge(message({ expirationTime: new Date(now.getTime() - 1000) }), expected),
    /expired/,
  );
  assert.throws(() => checkChallenge("Sign anything", expected), /another site/);
});
