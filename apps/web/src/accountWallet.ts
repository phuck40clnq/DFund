import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import type { Hex } from "viem";
import type { EvmWallet } from "./chain";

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
  return {
    address,
    chainId: `eip155:${chainId}`,
    getAccount,
    switchChain: async () => {},
    getEthereumProvider: async () => {
      throw new Error("Unlock your account wallet to sign.");
    },
    sign: async (message) => (await getAccount()).signMessage({ message }),
  };
}
