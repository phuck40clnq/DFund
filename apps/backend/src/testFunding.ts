import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { createWalletClient, http, keccak256, stringToHex, type Address, type Hex } from "viem";
import { privateKeyToAccount, mnemonicToAccount } from "viem/accounts";
import { factoryAbi } from "@dfund/shared";
import { db, transaction } from "./db.js";
import { chain, publicClient, rpcUrl, factoryAddress } from "./chain.js";
import {
  ClientError,
  bodyOf,
  createRateLimiter,
  numberOf,
  requireAddress,
  uuidOf,
} from "./helpers.js";
import { dripNetworkKey, gasDripConfig, type GasDripConfig } from "./testGasConfig.js";

export { gasDripConfig };

/** The server test wallet (ADR-014 #4, K-11): issues test tUSD and drips test ETH; never a fund member. */
const faucetAccount = () =>
  process.env.FAUCET_PRIVATE_KEY
    ? privateKeyToAccount(process.env.FAUCET_PRIVATE_KEY as Hex)
    : null;

// The faucet key signs one transaction at a time, until mined, so two sends never pick the same nonce.
let faucetQueue: Promise<unknown> = Promise.resolve();
function faucetTurn<T>(work: () => Promise<T>): Promise<T> {
  const turn = faucetQueue.then(work, work);
  faucetQueue = turn.catch(() => undefined);
  return turn;
}

export type GasDripDeps = {
  chainId: number;
  faucet: Address | null;
  config: GasDripConfig;
  getBalance(address: Address): Promise<bigint>;
  send(to: Address, value: bigint): Promise<Hex>;
  wait(hash: Hex): Promise<void>;
  allowAttempt(): boolean;
  /** Keyed hash of the caller's IPv4 address or IPv6 /64 (dripNetworkKey). */
  network: string;
};

/**
 * Sends test ETH to the signed-in user's own wallet, once per account, on Base Sepolia only.
 * It never touches a fund (R-74); the daily cap bounds what many accounts can take.
 */
export async function dripTestGas(user: Address, deps: GasDripDeps) {
  if (deps.chainId !== 84532)
    throw new ClientError("Test gas is available only on Base Sepolia", 403);
  if (!deps.faucet)
    throw new ClientError(
      "Test gas is not configured. Ask the operator to set up the faucet.",
      503,
    );
  const address = user.toLowerCase();
  const done = await db.query("SELECT 1 FROM test_gas_drips WHERE address=$1", [address]);
  if (done.rows.length) return { status: "already" as const };
  if ((await deps.getBalance(user)) >= deps.config.minimumBalance)
    return { status: "not-needed" as const };
  if (!deps.allowAttempt())
    throw new ClientError("Too many test gas requests from this network. Try again later.", 429);
  const reserved = await transaction(async (client) => {
    // One writer at a time, so concurrent requests cannot pass the daily cap together.
    await client.query("LOCK TABLE test_gas_drips IN SHARE ROW EXCLUSIVE MODE");
    const today = await client.query<{ count: string }>(
      "SELECT count(*) FROM test_gas_drips WHERE created_at > now() - interval '24 hours'",
    );
    if (Number(today.rows[0]?.count ?? 0) >= deps.config.dailyCap)
      throw new ClientError("Today's test gas is used up. Try again tomorrow.", 429);
    const fromNetwork = await client.query<{ count: string }>(
      "SELECT count(*) FROM test_gas_drips WHERE network_key=$1 AND created_at > now() - interval '24 hours'",
      [deps.network],
    );
    if (Number(fromNetwork.rows[0]?.count ?? 0) >= deps.config.networkDailyCap)
      throw new ClientError("This network has had today's test gas. Try again tomorrow.", 429);
    const inserted = await client.query(
      "INSERT INTO test_gas_drips(address,network_key,status,amount) VALUES($1,$2,'sending',$3) ON CONFLICT (address) DO NOTHING RETURNING address",
      [address, deps.network, deps.config.amount.toString()],
    );
    return inserted.rows.length === 1;
  });
  if (!reserved) return { status: "already" as const };
  const faucet = deps.faucet;
  const hash = await faucetTurn(async () => {
    let hash: Hex;
    try {
      if ((await deps.getBalance(faucet)) < deps.config.amount + deps.config.reserve)
        throw new ClientError("The test gas faucet is empty. Ask the operator to refill it.", 503);
      hash = await deps.send(user, deps.config.amount);
    } catch (error) {
      await db.query("DELETE FROM test_gas_drips WHERE address=$1 AND status='sending'", [address]);
      if (error instanceof ClientError) throw error;
      throw new ClientError("Could not send test gas. Try again in a minute.", 502);
    }
    // Once broadcast, the slot is spent even if confirmation is slow: never send twice.
    await db.query(
      "UPDATE test_gas_drips SET status='sent', transaction_hash=$2 WHERE address=$1",
      [address, hash],
    );
    try {
      await deps.wait(hash);
    } catch {
      throw new ClientError("Test gas was sent but is not confirmed yet. Wait a minute.", 502);
    }
    return hash;
  });
  return { status: "sent" as const, hash };
}

// Counts only real drip attempts; one classroom often shares one address.
const allowGasAttempt = createRateLimiter(20, 60 * 60_000);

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
  app.post("/wallet/test-gas", async (request) => {
    const user = await requireAddress(request);
    const account = faucetAccount();
    // request.ip is the proxy's CF-Connecting-IP on public (ADR-014 #10); hashed before storage.
    const network = dripNetworkKey(request.ip, process.env.PROXY_SECRET ?? "dfund-local");
    return dripTestGas(user, {
      chainId: chain.id,
      faucet: account?.address ?? null,
      config: gasDripConfig(),
      getBalance: (address) => publicClient.getBalance({ address }),
      send: (to, value) => {
        if (!account) throw new ClientError("Test gas is not configured", 503);
        return createWalletClient({ account, chain, transport: http(rpcUrl) }).sendTransaction({
          to,
          value,
        });
      },
      wait: async (hash) => {
        const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 60_000 });
        if (receipt.status !== "success") throw new Error("Test gas transfer reverted");
      },
      allowAttempt: () => allowGasAttempt(network),
      network,
    });
  });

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
    // Locally Anvil account 9 is the issuer; on Base Sepolia it is the faucet wallet (ADR-014 #4).
    const account =
      faucetAccount() ??
      (process.env.DEMO_LOCAL === "1"
        ? mnemonicToAccount("test test test test test test test test test test test junk", {
            addressIndex: 9,
          })
        : null);
    if (!account)
      throw new ClientError(
        "Test funding is not configured. Ask the operator to set up the faucet wallet.",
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
        "The test-token issuer does not match the faucet wallet. Contact the operator.",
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
        await faucetTurn(async () => {
          const hash = await wallet.writeContract({
            address: token,
            abi: creditAbi,
            functionName: "credit",
            args: [paymentId, user, BigInt(amount) * 1000000n],
          });
          const receipt = await publicClient.waitForTransactionReceipt({ hash });
          if (receipt.status !== "success") throw new Error("Credit transaction reverted");
        });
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
