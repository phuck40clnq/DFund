import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { createWalletClient, http, keccak256, stringToHex } from "viem";
import { privateKeyToAccount, mnemonicToAccount } from "viem/accounts";
import { factoryAbi } from "@dfund/shared";
import { db, transaction } from "./db.js";
import { chain, publicClient, rpcUrl, factoryAddress } from "./chain.js";
import { ClientError, bodyOf, numberOf, requireAddress, uuidOf } from "./helpers.js";

const creditAbi = [
  {
    type: "function",
    name: "issuer",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "credited",
    stateMutability: "view",
    inputs: [{ type: "bytes32" }],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "credit",
    stateMutability: "nonpayable",
    inputs: [{ type: "bytes32" }, { type: "address" }, { type: "uint256" }],
    outputs: [],
  },
] as const;
export function registerTestFundingRoutes(app: FastifyInstance) {
  app.post("/test-funding", async (request) => {
    const user = await requireAddress(request),
      body = bodyOf(request),
      key = uuidOf(body.key, "A valid payment key is required");
    if (chain.id !== 31337 && chain.id !== 84532)
      throw new ClientError("Test funding is available only on test networks", 403);
    const amount = numberOf(body.amount, 1, 1000, "Amount"),
      scenario = String(body.scenario ?? "success");
    if (!["success", "declined", "pending"].includes(scenario))
      throw new ClientError("Invalid test scenario");
    const payment = await transaction(async (client) => {
      // Serialize quota reservations for this account across tabs and server processes.
      // Keep RPC calls outside this transaction so a slow chain never holds the lock.
      await client.query("SELECT address FROM users WHERE address=$1 FOR UPDATE", [
        user.toLowerCase(),
      ]);
      const existing = await client.query<{
        id: string;
        status: string;
        amount: number;
        scenario: string;
      }>("SELECT * FROM test_payments WHERE payment_key=$1 AND address=$2", [
        key,
        user.toLowerCase(),
      ]);
      let payment = existing.rows[0];
      if (payment && (payment.amount !== amount || payment.scenario !== scenario))
        throw new ClientError("This payment key is already used for a different request", 409);
      if (!payment) {
        const count = await client.query<{ count: string }>(
          "SELECT count(*) FROM test_payments WHERE address=$1 AND created_at>now()-interval '1 hour'",
          [user.toLowerCase()],
        );
        if (Number(count.rows[0]?.count ?? 0) >= 10)
          throw new ClientError("Test top-up limit reached. Try again in an hour.", 429);
        const id = randomUUID();
        await client.query(
          "INSERT INTO test_payments(id,payment_key,address,amount,scenario,status) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING",
          [
            id,
            key,
            user.toLowerCase(),
            amount,
            scenario,
            scenario === "success" ? "processing" : scenario,
          ],
        );
        payment = (
          await client.query<{ id: string; status: string; amount: number; scenario: string }>(
            "SELECT * FROM test_payments WHERE payment_key=$1 AND address=$2",
            [key, user.toLowerCase()],
          )
        ).rows[0];
      }
      if (!payment) throw new ClientError("Payment key belongs to another account", 409);
      return payment;
    });
    if (payment.status !== "processing") return { paymentId: payment.id, status: payment.status };
    const account = process.env.RELAYER_PRIVATE_KEY
      ? privateKeyToAccount(process.env.RELAYER_PRIVATE_KEY as `0x${string}`)
      : process.env.DEMO_LOCAL === "1"
        ? mnemonicToAccount("test test test test test test test test test test test junk", {
            addressIndex: 9,
          })
        : null;
    if (!account)
      throw new ClientError(
        "Test funding is not configured. Ask the operator to enable the fee sponsor.",
        503,
      );
    const token = await publicClient.readContract({
      address: factoryAddress(),
      abi: factoryAbi,
      functionName: "token",
    });
    const issuer = await publicClient.readContract({
      address: token,
      abi: creditAbi,
      functionName: "issuer",
    });
    if (issuer.toLowerCase() !== account.address.toLowerCase())
      throw new ClientError(
        "The test-token issuer does not match the configured sponsor. Contact the operator.",
        503,
      );
    const paymentId = keccak256(stringToHex(payment.id));
    if (
      !(await publicClient.readContract({
        address: token,
        abi: creditAbi,
        functionName: "credited",
        args: [paymentId],
      }))
    ) {
      const wallet = createWalletClient({ account, chain, transport: http(rpcUrl) });
      try {
        const hash = await wallet.writeContract({
          address: token,
          abi: creditAbi,
          functionName: "credit",
          args: [paymentId, user, BigInt(amount) * 1000000n],
        });
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status !== "success") throw new Error("Credit transaction reverted");
      } catch (error) {
        // A retry or concurrent request may have credited it already. The contract is authoritative.
        if (
          !(await publicClient.readContract({
            address: token,
            abi: creditAbi,
            functionName: "credited",
            args: [paymentId],
          }))
        ) {
          app.log.warn({ error }, "Test credit failed");
          throw new ClientError(
            "Could not add test tokens. Retry this payment; it will not be credited twice.",
            502,
          );
        }
      }
    }
    await db.query("UPDATE test_payments SET status='credited' WHERE id=$1", [payment.id]);
    return { paymentId: payment.id, status: "credited" };
  });
}
