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
  walletMismatch,
} from "../src/injectedWallet.ts";
import { accountWallet } from "../src/accountWallet.ts";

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
  const state = { chainId, known: new Set([1]), locked, calls: [], account };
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
  const user = { address: provider.account.address, username: "pw_user" };
  // A password account that never chose MetaMask keeps the password unlock.
  await restoreSigner(user, provider, target);
  assert.equal(activeSigner(user.address), undefined);
  // An account without a password can only sign with the extension.
  await restoreSigner({ ...user, username: null }, provider, target);
  assert.ok(activeSigner(user.address));
  disconnectSigner();
  // Locked extension: nothing happens until the user signs, and no prompt opens on page load.
  provider.locked = true;
  await restoreSigner({ ...user, username: null }, provider, target);
  assert.equal(activeSigner(user.address), undefined);
  assert.ok(!provider.calls.includes("eth_requestAccounts"));
  // No extension at all.
  await restoreSigner({ ...user, username: null }, undefined, target);
  assert.equal(activeSigner(user.address), undefined);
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
