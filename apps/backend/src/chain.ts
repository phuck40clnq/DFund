import {
  createPublicClient,
  decodeEventLog,
  getAddress,
  http,
  parseAbi,
  type Address,
  type Hex,
} from "viem";
import { baseSepolia, foundry } from "viem/chains";

export const chain = process.env.DEMO_LOCAL === "1" ? foundry : baseSepolia;

export const publicClient = createPublicClient({
  chain,
  transport: http(
    process.env.RPC_URL ??
      (process.env.DEMO_LOCAL === "1" ? "http://127.0.0.1:8545" : "https://sepolia.base.org"),
  ),
});
export const factoryAbi = parseAbi([
  "event FundCreated(address indexed fund, address indexed creator, string name)",
  "function token() view returns (address)",
]);
export const fundAbi = parseAbi([
  "function name() view returns (string)",
  "function token() view returns (address)",
  "function members() view returns (address[])",
  "function threshold() view returns (uint256)",
  "function votingDuration() view returns (uint256)",
]);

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
  const [name, members, threshold, votingDuration, token, factoryToken] = await Promise.all([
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
    publicClient.readContract({ address: input.fundAddress, abi: fundAbi, functionName: "token" }),
    publicClient.readContract({ address: factory, abi: factoryAbi, functionName: "token" }),
  ]);
  const expected = input.members.map((member) => member.toLowerCase()).sort();
  const actual = members.map((member) => member.toLowerCase()).sort();
  return (
    name === input.name &&
    threshold === BigInt(input.threshold) &&
    votingDuration === BigInt(input.votingDuration) &&
    token.toLowerCase() === factoryToken.toLowerCase() &&
    expected.length === actual.length &&
    expected.every((member, index) => member === actual[index])
  );
}
