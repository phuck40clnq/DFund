import assert from "node:assert/strict";
import { after, test } from "node:test";
import Fastify from "fastify";
import cors from "@fastify/cors";
import { registerOriginGuard } from "./origin.js";
import { registerDemoRpc } from "./demoRpc.js";
import { ClientError } from "./validation.js";

const origin = "https://teacher-3001.asse.devtunnels.ms";
const app = Fastify();
await app.register(cors, { origin, credentials: true });
registerOriginGuard(app, origin, true);
app.setErrorHandler((error, _request, reply) =>
  reply.code(error instanceof ClientError ? error.statusCode : 500).send({ error: "Rejected" }),
);
app.post("/auth/probe", async () => ({ ok: true }));
let forwarded = 0;
registerDemoRpc(app, {
  origin,
  rpcUrl: "http://127.0.0.1:8545",
  authorize: async () => {},
  fetch: async () => {
    forwarded++;
    return Response.json({ jsonrpc: "2.0", id: 1, result: "0x7a69" });
  },
});
const direct = Fastify();
registerOriginGuard(direct, origin);
direct.post("/auth/probe", async () => ({ ok: true }));
after(async () => {
  await app.close();
  await direct.close();
});
const rewritten = {
  origin: "http://localhost:3001",
  "x-forwarded-host": "teacher-3001.asse.devtunnels.ms",
  "x-forwarded-proto": "https",
  "sec-fetch-site": "same-origin",
};

test("Dev Tunnels rewritten Origin reaches both the API and RPC behind the global guard", async () => {
  for (const local of ["http://localhost:3001", "https://localhost", "http://127.0.0.1:3001"]) {
    for (const url of ["/auth/probe", "/rpc"]) {
      const response = await app.inject({
        method: "POST",
        url,
        remoteAddress: "127.0.0.1",
        headers: { ...rewritten, origin: local },
        payload: { jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] },
      });
      assert.equal(response.statusCode, 200, response.body);
      assert.equal(response.headers["access-control-allow-origin"], origin);
    }
  }
  assert.equal(forwarded, 3);
});

test("rewritten origins cannot bypass the configured tunnel or browser origin checks", async () => {
  for (const headers of [
    { ...rewritten, "x-forwarded-host": "other-3001.asse.devtunnels.ms" },
    { ...rewritten, "x-forwarded-proto": "http" },
    { ...rewritten, "sec-fetch-site": "cross-site" },
    { ...rewritten, "sec-fetch-site": "same-site" },
    { ...rewritten, origin: "https://evil.example" },
    { origin: "http://localhost:3001" },
  ]) {
    for (const url of ["/auth/probe", "/rpc"]) {
      assert.equal(
        (
          await app.inject({
            method: "POST",
            url,
            headers,
            payload: {},
            remoteAddress: "127.0.0.1",
          })
        ).statusCode,
        403,
      );
    }
  }
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/auth/probe",
        headers: rewritten,
        remoteAddress: "192.0.2.10",
      })
    ).statusCode,
    403,
  );
});

test("ordinary hosting stays strict; public origin and non-browser requests retain existing behavior", async () => {
  assert.equal(
    (await direct.inject({ method: "POST", url: "/auth/probe", headers: rewritten })).statusCode,
    403,
  );
  for (const target of [app, direct]) {
    assert.equal(
      (await target.inject({ method: "POST", url: "/auth/probe", headers: { origin } })).statusCode,
      200,
    );
    assert.equal((await target.inject({ method: "POST", url: "/auth/probe" })).statusCode, 200);
    assert.equal(
      (await target.inject({ method: "POST", url: "/auth/probe", headers: { origin: "null" } }))
        .statusCode,
      403,
    );
  }
});

test("Referer fallback accepts only the exact public origin when Fetch Metadata is absent", async () => {
  const { "sec-fetch-site": _site, ...headers } = rewritten;
  void _site;
  for (const [referer, expected] of [
    [origin + "/funds", 200],
    ["https://evil.example/", 403],
    ["", 403],
  ] as const) {
    assert.equal(
      (await app.inject({ method: "POST", url: "/auth/probe", headers: { ...headers, referer } }))
        .statusCode,
      expected,
    );
  }
});
