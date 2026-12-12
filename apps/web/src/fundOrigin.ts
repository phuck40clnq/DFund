import {
  erc20Abi,
  getAddress,
  getContractAddress,
  isAddress,
  isAddressEqual,
  type Address,
  type PublicClient,
} from "viem";
import { sharedFactoryAbi } from "@dfund/shared";

/** Most factory funds one check looks through (bounded loop); a later fund is refused, never passed. */
export const MAX_CHECKED_FUNDS = 10_000;

const REFUSED = "DFund will not ask your wallet to approve a payment to it.";

/**
 * Verify-before-sign for token approvals: `fund` must be a fund the configured factory created, and
 * its token must be the factory's token. Throws instead of asking for an approval.
 *
 * `factory` is the SharedFund factory for a SharedFund and the old-fund factory (`TreasuryFactory`)
 * for an old fund. Both have the same `fundCount`, `fundAt` and `token` views (03-contract §7.1),
 * and both create funds with CREATE, so fund number `i` sits at the address derived from nonce
 * `i + 1`. That finds the index locally; `fundAt(i)` on chain then confirms it.
 */
export async function verifyFundOrigin(
  client: Pick<PublicClient, "readContract">,
  { factory, fund, fundToken }: { factory: Address | null; fund: Address; fundToken: Address },
): Promise<void> {
  if (!factory)
    throw new Error(`DFund cannot check where this fund comes from right now. ${REFUSED}`);
  const [count, factoryToken] = await Promise.all([
    client.readContract({ address: factory, abi: sharedFactoryAbi, functionName: "fundCount" }),
    client.readContract({ address: factory, abi: sharedFactoryAbi, functionName: "token" }),
  ]);
  if (!isAddressEqual(fundToken, factoryToken))
    throw new Error(`This fund does not use DFund's token. ${REFUSED}`);
  const limit = count < BigInt(MAX_CHECKED_FUNDS) ? Number(count) : MAX_CHECKED_FUNDS;
  for (let index = 0; index < limit; index++) {
    if (!isAddressEqual(getContractAddress({ from: factory, nonce: BigInt(index + 1) }), fund))
      continue;
    const listed = await client.readContract({
      address: factory,
      abi: sharedFactoryAbi,
      functionName: "fundAt",
      args: [BigInt(index)],
    });
    if (isAddressEqual(listed, fund)) return;
    break;
  }
  throw new Error(`This fund was not created by DFund's fund factory. ${REFUSED}`);
}

/** Old-fund Contribute: check the fund's origin, then say whether `value` needs a token approval. */
export async function legacyContributionNeedsApproval(
  client: Pick<PublicClient, "readContract">,
  {
    legacyFactory,
    fund,
    fundToken,
    owner,
    value,
  }: {
    legacyFactory: string | null | undefined;
    fund: Address;
    fundToken: Address;
    owner: Address;
    value: bigint;
  },
): Promise<boolean> {
  const factory = legacyFactory && isAddress(legacyFactory) ? getAddress(legacyFactory) : null;
  await verifyFundOrigin(client, { factory, fund, fundToken });
  const allowance = await client.readContract({
    address: fundToken,
    abi: erc20Abi,
    functionName: "allowance",
    args: [owner, fund],
  });
  return allowance < value;
}
