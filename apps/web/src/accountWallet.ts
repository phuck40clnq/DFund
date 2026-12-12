import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import type { Hex } from "viem";
import type { EvmWallet } from "./chain";
import { activeSigner } from "./injectedWallet.ts";

/** Keys live only in this session's memory; reload restores a locked wallet. */
export function accountWallet(
  address: string,
  chainId: number,
  unlock: () => Promise<Hex>,
  isCurrent: () => boolean,
  initialKey?: Hex,
): EvmWallet {
  const validate = (key: Hex) => {
    const account = privateKeyToAccount(key);
    if (account.address.toLowerCase() !== address.toLowerCase())
      throw new Error("The wallet does not match your account. Sign in again.");
    return account;
  };
  let account: PrivateKeyAccount | undefined = initialKey ? validate(initialKey) : undefined;
  let pending: Promise<PrivateKeyAccount> | undefined;
  const getAccount = async () => {
    if (!isCurrent()) {
      account = undefined;
      throw new Error("Your account changed. Sign in again.");
    }
    if (account) return account;
    pending ??= unlock()
      .then((key) => {
        if (!isCurrent()) throw new Error("Your account changed. Sign in again.");
        account = validate(key);
        return account;
      })
      .finally(() => {
        pending = undefined;
      });
    return pending;
  };
  // A connected MetaMask for this address signs instead of the in-tab key (04-wallet-auth.md §8.1).
  const extension = () => {
    const signer = activeSigner(address);
    if (signer && !isCurrent()) throw new Error("Your account changed. Sign in again.");
    return signer;
  };
  return {
    address,
    chainId: `eip155:${chainId}`,
    // send() and signVote() use the provider path when there is no getAccount.
    get getAccount() {
      return activeSigner(address) ? undefined : getAccount;
    },
    switchChain: async (id) => extension()?.switchChain(id),
    getEthereumProvider: async () => {
      const signer = extension();
      if (signer) return signer.getEthereumProvider();
      throw new Error("Unlock your account wallet to sign.");
    },
    sign: async (message) => {
      const signer = extension();
      return signer ? signer.sign(message) : (await getAccount()).signMessage({ message });
    },
  };
}
