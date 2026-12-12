import { BaseError, ContractFunctionRevertedError, ContractFunctionZeroDataError } from "viem";

/**
 * 05-app.md §2.6: a call that reverts, or an address that answers no data, means the contract has no such
 * function. Anything else, such as a network failure, says nothing about the contract.
 */
export function isMissingFunction(error: unknown): boolean {
  return (
    error instanceof BaseError &&
    Boolean(
      error.walk(
        (cause) =>
          cause instanceof ContractFunctionRevertedError ||
          cause instanceof ContractFunctionZeroDataError,
      ),
    )
  );
}

/**
 * Whether an address is a SharedFund: `sharedFundVersion()` answers 1. Only answers the contract gave are
 * remembered; a failed read rejects and is asked again next time, so a network error never turns a
 * SharedFund into an old fund for the rest of the session.
 */
export function sharedFundDetector(readVersion: (address: `0x${string}`) => Promise<bigint>) {
  const kinds = new Map<string, Promise<boolean>>();
  return (address: string): Promise<boolean> => {
    const key = address.toLowerCase();
    const known = kinds.get(key);
    if (known) return known;
    const answer = readVersion(address as `0x${string}`).then(
      (version) => version === 1n,
      (error: unknown) => {
        if (isMissingFunction(error)) return false;
        kinds.delete(key);
        throw error;
      },
    );
    kinds.set(key, answer);
    return answer;
  };
}
