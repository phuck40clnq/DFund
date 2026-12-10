import type { FastifyInstance } from "fastify";
import { BaseError, ContractFunctionRevertedError, createWalletClient, http } from "viem";
import { mnemonicToAccount, privateKeyToAccount } from "viem/accounts";
import { contractErrorAbi, fundAbi } from "@dfund/shared";
import { chain, isSharedFund, publicClient, rpcUrl } from "./chain.js";
import {
  ClientError,
  bodyOf,
  createRateLimiter,
  hexOf,
  requireAddress,
  requireFundMember,
} from "./helpers.js";

const local = process.env.DEMO_LOCAL === "1";
const demoMnemonic = "test test test test test test test test test test test junk";

/**
 * The account that pays gas for signed votes. Locally it is Anvil's last prefunded account; elsewhere it must
 * be configured, and it needs test ETH like any wallet. Without it, relaying is simply switched off.
 */
const account = process.env.RELAYER_PRIVATE_KEY
  ? privateKeyToAccount(process.env.RELAYER_PRIVATE_KEY as `0x${string}`)
  : local
    ? mnemonicToAccount(demoMnemonic, { addressIndex: 9 })
    : null;
const wallet = account ? createWalletClient({ account, chain, transport: http(rpcUrl) }) : null;

export const relayerAddress = account?.address ?? null;

// A member votes once per proposal, so this only needs to stop someone draining the relayer in bulk.
const allowRelay = createRateLimiter(local ? 600 : 30, 60 * 60_000);
const MIN_RELAYER_BALANCE = 10n ** 14n; // 0.0001 ETH

const reasons: Record<string, string> = {
  AlreadyVoted: "You have already voted on this proposal.",
  NotActive: "Voting has closed for this proposal.",
  NotMember: "You are not an approver for this fund.",
  InvalidSignature: "Invalid vote signature. Please sign again.",
  UnknownProposal: "Proposal not found.",
};

export function registerRelayRoutes(app: FastifyInstance) {
  app.post("/relay/vote", async (request) => {
    if (!account || !wallet) throw new ClientError("Sponsored voting is not enabled", 503);
    const user = await requireAddress(request);
    const body = bodyOf(request);
    const { fund } = await requireFundMember(request, body.fund);
    // R-74: the server never moves a SharedFund's money or votes, so it never sponsors those votes.
    if (await isSharedFund(fund))
      throw new ClientError(
        "Sponsored voting is not available for this fund type. Vote with your own wallet.",
        409,
      );
    if (typeof body.id !== "string" || !/^\d{1,18}$/.test(body.id))
      throw new ClientError("Invalid proposal ID");
    if (typeof body.approve !== "boolean") throw new ClientError("Invalid vote choice");
    const signature = hexOf(body.signature, 65, "Signature");
    if (!allowRelay(user.toLowerCase()))
      throw new ClientError("Sponsored vote limit reached. Please try again later.", 429);
    if ((await publicClient.getBalance({ address: account.address })) < MIN_RELAYER_BALANCE)
      throw new ClientError(
        "The fee sponsor has run out of test ETH. Vote using your own wallet instead.",
        503,
      );
    // The voter is always the signed-in user, whoever the signature claims to be from.
    try {
      const { request: call } = await publicClient.simulateContract({
        account,
        address: fund,
        abi: [...fundAbi, ...contractErrorAbi],
        functionName: "voteBySig",
        args: [BigInt(body.id), body.approve, user, signature],
      });
      const hash = await wallet.writeContract(call);
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new ClientError("Transaction reverted", 502);
      return { transactionHash: hash };
    } catch (error) {
      if (error instanceof ClientError) throw error;
      const revert =
        error instanceof BaseError
          ? error.walk((item) => item instanceof ContractFunctionRevertedError)
          : null;
      const name = revert instanceof ContractFunctionRevertedError ? revert.data?.errorName : null;
      if (name && reasons[name]) throw new ClientError(reasons[name]);
      app.log.warn({ error }, "Relayed vote failed");
      throw new ClientError("Could not sponsor your vote. Try again or use your own wallet.", 502);
    }
  });
}
