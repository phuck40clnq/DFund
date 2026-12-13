process.env.NODE_ENV = "production";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import cookie from "@fastify/cookie";

// ADR-014 #10–#12: the public API behind the Cloudflare Pages proxy, run with NODE_ENV=production.
delete process.env.SERVE_WEB;
process.env.DEMO_LOCAL = "1"; // only for the embedded test database
process.env.DEMO_DATA_DIR = await mkdtemp(join(tmpdir(), "dfund-public-mode-"));
const { initializeDatabase, closeDatabase } = await import("./db.js");
const { registerAuthRoutes } = await import("./auth.js");
const { registrationBody, nextIp } = await import("./testAccounts.js");
const { registerOriginGuard } = await import("./origin.js");
const { proxySecret, registerProxyGate, proxySecretHeader, clientIpHeader } =
  await import("./proxyGate.js");
const { ClientError } = await import("./validation.js");
await initializeDatabase();

const site = "https://dfund.pages.dev";
const secret = "s".repeat(43);
const apps: ReturnType<typeof Fastify>[] = [];
after(async () => {
  for (const app of apps) await app.close();
  await closeDatabase();
});
function server() {
  const app = Fastify({ trustProxy: true });
  app.setErrorHandler((error, _request, reply) =>
    reply.code(error instanceof ClientError ? error.statusCode : 500).send({ error: "Rejected" }),
  );
  apps.push(app);
  return app;
}

test("a public API needs a strong PROXY_SECRET; local, SERVE_WEB and development need none", () => {
  const live = { NODE_ENV: "production" };
  for (const value of [undefined, "", "short", "x".repeat(31), `${"x".repeat(40)} space`])
    assert.throws(() => proxySecret({ ...live, PROXY_SECRET: value }), /PROXY_SECRET/);
  assert.equal(proxySecret({ ...live, PROXY_SECRET: secret }), secret);
  assert.equal(proxySecret({ ...live, SERVE_WEB: "1" }), null);
  assert.equal(proxySecret({ ...live, DEMO_LOCAL: "1" }), null);
  assert.equal(proxySecret({ NODE_ENV: "development" }), null);
});

const gated = server();
registerProxyGate(gated, secret);
gated.get("/health", async () => ({ status: "ok" }));
gated.get("/config", async () => ({ chainId: 84532 }));
gated.post("/wallet/test-gas", async (request) => ({ ip: request.ip }));

test("a direct call to the backend without the proxy secret is refused, except /health", async () => {
  const proxied = { [proxySecretHeader]: secret, [clientIpHeader]: "203.0.113.7" };
  for (const headers of [
    {},
    { "x-forwarded-for": "203.0.113.7" },
    { ...proxied, [proxySecretHeader]: "s".repeat(42) },
    { ...proxied, [proxySecretHeader]: `${secret}x` },
    { [proxySecretHeader]: secret },
    { ...proxied, [clientIpHeader]: "203.0.113.7, 6.6.6.6" },
    { ...proxied, [clientIpHeader]: "not-an-ip" },
  ])
    for (const [method, url] of [
      ["GET", "/config"],
      ["POST", "/wallet/test-gas"],
    ] as const)
      assert.equal((await gated.inject({ method, url, headers })).statusCode, 403, url);
  for (const url of ["/health", "/health?probe=1"])
    assert.equal((await gated.inject({ method: "GET", url })).statusCode, 200);
  assert.equal((await gated.inject({ url: "/config", headers: proxied })).statusCode, 200);
});

test("the client IP comes only from the proxy, never from a caller's X-Forwarded-For", async () => {
  for (const ip of ["203.0.113.7", "2001:db8::7"]) {
    const result = await gated.inject({
      method: "POST",
      url: "/wallet/test-gas",
      headers: {
        [proxySecretHeader]: secret,
        [clientIpHeader]: ip,
        "x-forwarded-for": "6.6.6.6",
      },
    });
    assert.equal(result.statusCode, 200, result.body);
    assert.equal(result.json().ip, ip);
  }
});

test("in production a state-changing request without Origin is refused", async () => {
  const guarded = server();
  registerOriginGuard(guarded, site);
  guarded.post("/drafts", async () => ({ ok: true }));
  guarded.get("/drafts", async () => ({ ok: true }));
  const post = (headers: Record<string, string>) =>
    guarded.inject({ method: "POST", url: "/drafts", headers, payload: {} });
  assert.equal((await post({})).statusCode, 403);
  assert.equal((await post({ origin: "null" })).statusCode, 403);
  assert.equal((await post({ origin: "https://evil.example" })).statusCode, 403);
  assert.equal((await post({ origin: site })).statusCode, 200);
  assert.equal((await guarded.inject({ url: "/drafts" })).statusCode, 200);
  process.env.NODE_ENV = "development";
  try {
    // Local tools may still post without Origin outside production.
    assert.equal((await post({})).statusCode, 200);
  } finally {
    process.env.NODE_ENV = "production";
  }
});

test("behind the Pages proxy the session cookie is Secure, HttpOnly and SameSite=Lax", async () => {
  const auth = server();
  await auth.register(cookie);
  registerAuthRoutes(auth);
  const { body } = await registrationBody(auth, "public_mode", "correct horse battery staple 7");
  assert.ok(body);
  const result = await auth.inject({
    method: "POST",
    url: "/auth/register",
    remoteAddress: nextIp(),
    payload: body,
  });
  assert.equal(result.statusCode, 200, result.body);
  const session = result.cookies[0];
  assert.ok(session);
  assert.equal(session.secure, true);
  assert.equal(session.httpOnly, true);
  assert.equal(session.sameSite, "Lax");
});
