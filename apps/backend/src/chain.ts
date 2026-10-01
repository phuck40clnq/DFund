import { createPublicClient, decodeEventLog, getAddress, http, type Address, type Hex } from "viem";
import { baseSepolia, foundry } from "viem/chains";
import { factoryAbi, fundAbi, samePolicy, type FundPolicy } from "@dfund/shared";

export const chain = process.env.DEMO_LOCAL === "1" ? foundry : baseSepolia;

export const rpcUrl =
  process.env.RPC_URL ??
  (process.env.DEMO_LOCAL === "1" ? "http://127.0.0.1:8545" : "https://sepolia.base.org");
export const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
export function factoryAddress(): Address {
  if (!process.env.FACTORY_ADDRESS) throw new Error("FACTORY_ADDRESS is required");
  return getAddress(process.env.FACTORY_ADDRESS);
}

export async function verifyFundDeployment(input: {
  fundAddress: Address;
  transactionHash: Hex;
  owner: Address;
  name: string;
  members: Address[];
  threshold: number;
  votingDuration: number;
  policy: FundPolicy;
}): Promise<boolean> {
  const factory = factoryAddress();
  const receipt = await publicClient.getTransactionReceipt({ hash: input.transactionHash });
  if (receipt.status !== "success") return false;
  const transaction = await publicClient.getTransaction({ hash: input.transactionHash });
  if (
    transaction.from.toLowerCase() !== input.owner.toLowerCase() ||
    transaction.to?.toLowerCase() !== factory.toLowerCase()
  )
    return false;
  const created = receipt.logs.some((log) => {
    if (log.address.toLowerCase() !== factory.toLowerCase()) return false;
    try {
      const event = decodeEventLog({ abi: factoryAbi, data: log.data, topics: log.topics });
      return (
        event.eventName === "FundCreated" &&
        event.args.fund.toLowerCase() === input.fundAddress.toLowerCase() &&
        event.args.creator.toLowerCase() === input.owner.toLowerCase()
      );
    } catch {
      return false;
    }
  });
  if (!created) return false;
  const [name, members, threshold, votingDuration, token, factoryToken, rawPolicy] =
    await Promise.all([
      publicClient.readContract({ address: input.fundAddress, abi: fundAbi, functionName: "name" }),
      publicClient.readContract({
        address: input.fundAddress,
        abi: fundAbi,
        functionName: "members",
      }),
      publicClient.readContract({
        address: input.fundAddress,
        abi: fundAbi,
        functionName: "threshold",
      }),
      publicClient.readContract({
        address: input.fundAddress,
        abi: fundAbi,
        functionName: "votingDuration",
      }),
      publicClient.readContract({
        address: input.fundAddress,
        abi: fundAbi,
        functionName: "token",
      }),
      publicClient.readContract({ address: factory, abi: factoryAbi, functionName: "token" }),
      publicClient.readContract({
        address: input.fundAddress,
        abi: fundAbi,
        functionName: "policy",
      }),
    ]);
  const policy: FundPolicy = {
    largeSpendBps: Number(rawPolicy[0]),
    largeThreshold: Number(rawPolicy[1]),
    timelock: Number(rawPolicy[2]),
    vetoThreshold: Number(rawPolicy[3]),
  };
  const expected = input.members.map((member) => member.toLowerCase()).sort();
  const actual = members.map((member) => member.toLowerCase()).sort();
  return (
    name === input.name &&
    threshold === BigInt(input.threshold) &&
    votingDuration === BigInt(input.votingDuration) &&
    samePolicy(policy, input.policy) &&
    token.toLowerCase() === factoryToken.toLowerCase() &&
    expected.length === actual.length &&
    expected.every((member, index) => member === actual[index])
  );
}
