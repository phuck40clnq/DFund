// MetaMask stand-in for browser checks: the page gets `window.ethereum`, and every request is answered
// here by a viem account that signs locally and sends raw transactions to Anvil, like MetaMask would.
import { createWalletClient, http } from "viem";
import { foundry } from "viem/chains";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const RPC = process.env.RPC_URL ?? "http://127.0.0.1:8545";
const fail = (code, message) => Object.assign(new Error(message), { code });

export function mockExtension(key = generatePrivateKey()) {
  const wallet = {
    account: privateKeyToAccount(key),
    chainId: 1,
    known: new Set([1]),
    reject: false,
    locked: false,
    added: null,
    calls: [],
    sent: [],
    use(nextKey) {
      this.account = privateKeyToAccount(nextKey);
    },
  };
  const own = (address) => {
    if (String(address).toLowerCase() !== wallet.account.address.toLowerCase())
      throw fail(4100, "The requested account has not been authorized.");
  };
  wallet.handle = async ({ method, params = [] }) => {
    wallet.calls.push(method);
    switch (method) {
      case "eth_requestAccounts":
        wallet.locked = false;
        return [wallet.account.address];
      case "eth_accounts":
        return wallet.locked ? [] : [wallet.account.address];
      case "eth_chainId":
        return `0x${wallet.chainId.toString(16)}`;
      case "wallet_switchEthereumChain": {
        const id = parseInt(params[0].chainId, 16);
        if (!wallet.known.has(id)) throw fail(4902, "Unrecognized chain ID.");
        wallet.chainId = id;
        return null;
      }
      case "wallet_addEthereumChain":
        wallet.added = params[0];
        wallet.known.add(parseInt(params[0].chainId, 16));
        return null;
      case "personal_sign":
        own(params[1]);
        if (wallet.reject) throw fail(4001, "User rejected the request.");
        return wallet.account.signMessage({ message: { raw: params[0] } });
      case "eth_signTypedData_v4":
        own(params[0]);
        if (wallet.reject) throw fail(4001, "User rejected the request.");
        return wallet.account.signTypedData(JSON.parse(params[1]));
      case "eth_sendTransaction": {
        const [tx] = params;
        own(tx.from);
        if (wallet.reject) throw fail(4001, "User rejected the request.");
        if (wallet.chainId !== foundry.id) throw fail(-32603, "Wrong network.");
        const client = createWalletClient({
          account: wallet.account,
          chain: foundry,
          transport: http(RPC),
        });
        const hash = await client.sendTransaction({
          to: tx.to,
          data: tx.data,
          ...(tx.value ? { value: BigInt(tx.value) } : {}),
        });
        wallet.sent.push(hash);
        return hash;
      }
      default: {
        const response = await fetch(RPC, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        });
        const body = await response.json();
        if (body.error) throw fail(body.error.code, body.error.message);
        return body.result;
      }
    }
  };
  return wallet;
}

/** Installs the stand-in before any page script runs, in this page and every page it navigates to. */
export async function installExtension(page, wallet) {
  await page.exposeFunction("__dfundExtension", async (request) => {
    try {
      return { result: (await wallet.handle(request)) ?? null };
    } catch (error) {
      return { error: { code: error.code ?? -32603, message: error.message ?? String(error) } };
    }
  });
  await page.evaluateOnNewDocument(() => {
    const handlers = {};
    window.ethereum = {
      isMetaMask: true,
      async request(args) {
        const { result, error } = await window.__dfundExtension(args);
        if (error) throw Object.assign(new Error(error.message), { code: error.code });
        return result;
      },
      on(event, handler) {
        (handlers[event] ??= new Set()).add(handler);
      },
      removeListener(event, handler) {
        handlers[event]?.delete(handler);
      },
      __emit(event, payload) {
        handlers[event]?.forEach((handler) => handler(payload));
      },
    };
  });
}

/** Fires an EIP-1193 event in the page, as MetaMask does when the user switches account or network. */
export async function emitExtension(page, event, payload) {
  await page.evaluate((name, value) => window.ethereum.__emit(name, value), event, payload);
}
