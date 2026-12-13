import type { FastifyInstance, FastifyRequest } from "fastify";
import { createRateLimiter } from "./validation.js";
import { requestOriginAllowed } from "./origin.js";

const readMethods = new Set([
  "eth_chainId",
  "net_version",
  "eth_blockNumber",
  "eth_call",
  "eth_estimateGas",
  "eth_getBalance",
  "eth_getCode",
  "eth_getTransactionCount",
  "eth_gasPrice",
  "eth_maxPriorityFeePerGas",
  "eth_feeHistory",
  "eth_getLogs",
  "eth_getBlockByNumber",
  "eth_getBlockByHash",
  "eth_getTransactionByHash",
  "eth_getTransactionReceipt",
]);

/** Expose only browser operations, never Anvil's unlocked accounts or admin API. */
export function registerDemoRpc(
  app: FastifyInstance,
  options: {
    origin: string;
    rpcUrl: string;
    authorize: (request: FastifyRequest) => Promise<unknown>;
    fetch?: typeof fetch;
  },
) {
  const upstream = new URL(options.rpcUrl);
  if (upstream.protocol !== "http:" || upstream.hostname !== "127.0.0.1")
    throw new Error("Shared demo RPC must use local Anvil on 127.0.0.1");
  const allow = createRateLimiter(1200, 60_000);
  app.post("/rpc", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    if (!requestOriginAllowed(request, options.origin, true))
      return reply.code(403).send({ error: "Request origin is not allowed" });
    if (!allow(request.ip)) return reply.code(429).send({ error: "Too many RPC requests" });
    const body = request.body;
    const invalid = {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32600, message: "Invalid RPC request" },
    };
    if (!body || typeof body !== "object" || Array.isArray(body)) return invalid;
    const rpc = body as Record<string, unknown>;
    if (
      rpc.jsonrpc !== "2.0" ||
      typeof rpc.method !== "string" ||
      !(typeof rpc.id === "string" || (typeof rpc.id === "number" && Number.isFinite(rpc.id))) ||
      (rpc.params !== undefined && !Array.isArray(rpc.params))
    )
      return invalid;
    if (!readMethods.has(rpc.method) && rpc.method !== "eth_sendRawTransaction")
      return {
        jsonrpc: "2.0",
        id: rpc.id,
        error: { code: -32601, message: "RPC method is not available" },
      };
    if (rpc.method === "eth_sendRawTransaction") await options.authorize(request);
    try {
      const response = await (options.fetch ?? fetch)(upstream, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: rpc.id,
          method: rpc.method,
          params: rpc.params ?? [],
        }),
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error("RPC failed");
      return await response.json();
    } catch {
      return reply.code(502).send({
        jsonrpc: "2.0",
        id: rpc.id,
        error: { code: -32000, message: "Local blockchain is unavailable" },
      });
    }
  });
}
