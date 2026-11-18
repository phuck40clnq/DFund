import assert from "node:assert/strict";
import { after, test } from "node:test";
import Fastify from "fastify";
import { registerDemoRpc } from "./demoRpc.js";

const app = Fastify();
const origin = "https://example-3001.devtunnels.ms";
const forwarded: Record<string, unknown>[] = [];
let fail = false;
registerDemoRpc(app, {
  origin,
  rpcUrl: "http://127.0.0.1:8545",
  authorize: async (request) => {
    if (request.headers.cookie !== "test-session")
      throw Object.assign(new Error("Sign in to continue"), { statusCode: 401 });
  },
  fetch: async (url, init) => {
    assert.equal(String(url), "http://127.0.0.1:8545/");
    assert.equal(init?.redirect, "error");
    if (fail) throw new Error("Internal RPC connection details must not be exposed");
    const rpc = JSON.parse(String(init?.body));
    forwarded.push(rpc);
    return Response.json({
      jsonrpc: "2.0",
      id: rpc.id,
      result: rpc.method === "eth_chainId" ? "0x7a69" : "0x",
    });
  },
});
after(() => app.close());
const call = (method: string, cookie?: string, from = origin) =>
  app.inject({
    method: "POST",
    url: "/rpc",
    headers: { origin: from, ...(cookie ? { cookie } : {}) },
    payload: { jsonrpc: "2.0", id: 1, method, params: [] },
  });

test("anonymous chain reads support public verification without forwarding cookies", async () => {
  const response = await call("eth_chainId", "private-cookie");
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().result, "0x7a69");
  assert.equal(response.headers["cache-control"], "no-store");
  assert.deepEqual(forwarded.at(-1), { jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] });
});

test("admin, unlocked-account and arbitrary RPC methods never reach Anvil", async () => {
  const count = forwarded.length;
  for (const method of [
    "anvil_setBalance",
    "anvil_reset",
    "evm_snapshot",
    "evm_revert",
    "eth_accounts",
    "eth_sendTransaction",
    "personal_sign",
    "debug_traceCall",
  ]) {
    assert.equal((await call(method, "test-session")).json().error.code, -32601);
  }
  assert.equal(forwarded.length, count);
});

test("only a signed-in account can forward an already signed transaction", async () => {
  const count = forwarded.length;
  assert.equal((await call("eth_sendRawTransaction")).statusCode, 401);
  assert.equal(forwarded.length, count);
  assert.equal((await call("eth_sendRawTransaction", "test-session")).statusCode, 200);
  assert.equal(forwarded.length, count + 1);
});

test("cross-origin, malformed and batched requests do not reach Anvil", async () => {
  const count = forwarded.length;
  assert.equal((await call("eth_chainId", undefined, "https://other.example")).statusCode, 403);
  for (const payload of [
    [],
    [{ jsonrpc: "2.0", id: 1, method: "anvil_reset" }],
    { jsonrpc: "2.0", method: "eth_chainId" },
    { jsonrpc: "2.0", id: 1, method: "eth_call", params: {} },
  ]) {
    const result = await app.inject({ method: "POST", url: "/rpc", payload });
    assert.equal(result.json().error.code, -32600);
  }
  assert.equal(forwarded.length, count);
});

test("RPC failures produce a redacted retryable response", async () => {
  fail = true;
  try {
    const response = await call("eth_chainId");
    assert.equal(response.statusCode, 502);
    assert.equal(response.json().error.message, "Local blockchain is unavailable");
    assert.ok(!response.body.includes("Internal"));
  } finally {
    fail = false;
  }
});

test("RPC upstream cannot be configured as a remote service", () => {
  const other = Fastify();
  assert.throws(
    () =>
      registerDemoRpc(other, {
        origin,
        rpcUrl: "https://remote.example",
        authorize: async () => {},
      }),
    /local Anvil/,
  );
});
