import { useEffect, useState } from "react";
import { getAddress } from "viem";
import { ProposalState } from "@dfund/shared";
import { money, readFund } from "./chain";
import { proposalStates } from "./proposalData";
import { isSharedFund, sharedOpenStates } from "./sharedChain";

export type FundStats = { balance: bigint; token: string; open?: number };
/** undefined: still loading; null: the balance could not be read. */
export type FundStatsMap = Partial<Record<string, FundStats | null>>;

export function displayBalance(value: bigint) {
  return money(value).replace(/\d+/, (whole) => BigInt(whole).toLocaleString("en-US"));
}

/** Balance and open proposals of each fund, read from the chain (05-app.md §5.2). */
export function useFundStats(funds: { fund_address: string }[]) {
  const [stats, setStats] = useState<FundStatsMap>({});
  useEffect(() => {
    let cancelled = false;
    for (const { fund_address: address } of funds) {
      const update = (data: FundStats | null) => {
        if (!cancelled) setStats((previous) => ({ ...previous, [address]: data }));
      };
      void Promise.resolve()
        .then(async () => {
          const fund = getAddress(address);
          return { fund, ...(await readFund(fund)) };
        })
        .then(
          async ({ fund, balance, token, proposalCount }) => {
            if (cancelled) return;
            update({ balance, token });
            try {
              const states = await proposalStates(fund, proposalCount);
              const shared = await isSharedFund(fund);
              const open = states.filter(({ state }) =>
                shared
                  ? sharedOpenStates.includes(state)
                  : state === ProposalState.Active ||
                    state === ProposalState.Approved ||
                    state === ProposalState.Queued,
              );
              update({ balance, token, open: open.length });
            } catch {
              // A failed proposal read should not hide the confirmed balance.
            }
          },
          () => update(null),
        );
    }
    return () => {
      cancelled = true;
    };
  }, [funds]);
  return stats;
}
