import { type Address } from "viem";
import { fundAbi, publicClient, readProposal } from "./chain";

/** Bounded batches: include old proposals without flooding the RPC with concurrent calls. */
export async function proposalStates(address: Address, count: bigint) {
  const rows: { id: bigint; state: number }[] = [];
  for (let start = 0n; start < count; start += 20n) {
    const size = Number(count - start < 20n ? count - start : 20n);
    rows.push(
      ...(await Promise.all(
        Array.from({ length: size }, async (_, i) => {
          const id = start + BigInt(i);
          const state = await publicClient.readContract({
            address,
            abi: fundAbi,
            functionName: "state",
            args: [id],
          });
          return { id, state: Number(state) };
        }),
      )),
    );
  }
  return rows;
}

export async function proposalPage(address: Address, count: bigint, limit: number) {
  const first = count > BigInt(limit) ? count - BigInt(limit) : 0n;
  const rows: { id: bigint; value: Awaited<ReturnType<typeof readProposal>> }[] = [];
  for (let start = first; start < count; start += 10n) {
    rows.push(
      ...(await Promise.all(
        Array.from({ length: Number(count - start < 10n ? count - start : 10n) }, async (_, i) => {
          const id = start + BigInt(i);
          return { id, value: await readProposal(address, id) };
        }),
      )),
    );
  }
  return rows.reverse();
}
