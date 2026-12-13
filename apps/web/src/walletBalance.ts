import { erc20Abi, type Address, type PublicClient } from "viem";

/** Reads the wallet's token balance now (the page's copy can lag a top-up) and refuses `value` above it. */
export async function walletCovers(
  client: Pick<PublicClient, "readContract">,
  {
    token,
    owner,
    value,
    money,
  }: { token: Address; owner: Address; value: bigint; money: (amount: bigint) => string },
): Promise<bigint> {
  let balance: bigint;
  try {
    balance = await client.readContract({
      address: token,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [owner],
    });
  } catch {
    throw new Error("Could not read your wallet balance. Nothing was signed.");
  }
  if (value > balance) throw new Error(`Your wallet has ${money(balance)}. Get test tokens first.`);
  return balance;
}
