import assert from "node:assert/strict";
import { test } from "node:test";
import { backendOrigin, isPageRequest, toBackend } from "../../../infra/cloudflare/proxy.js";
import { onRequest } from "../../../infra/cloudflare/functions/[[path]].js";

// ADR-014 #2: the Cloudflare Pages Function that keeps the API on the site's own origin.
const site = "https://dfund.pages.dev";
const backend = "https://dfund-api.onrender.com";
const secret = "p".repeat(43);

test("only browser page loads and built files are served by Pages; the rest goes to the API", () => {
  const html = { accept: "text/html,application/xhtml+xml" };
  assert.equal(isPageRequest(new Request(`${site}/organizations`, { headers: html })), true);
  assert.equal(
    isPageRequest(new Request(`${site}/audit/0x1`, { method: "HEAD", headers: html })),
    true,
  );
  assert.equal(isPageRequest(new Request(`${site}/organizations`)), false);
  // Built files stay on Pages even if _routes.json is missing (wrangler pages dev).
  assert.equal(isPageRequest(new Request(`${site}/assets/index-abc.js`)), true);
  assert.equal(isPageRequest(new Request(`${site}/favicon.svg`)), true);
  assert.equal(isPageRequest(new Request(`${site}/funds/0x1/members`)), false);
  assert.equal(isPageRequest(new Request(`${site}/assets/x.js`, { method: "POST" })), false);
  assert.equal(
    isPageRequest(new Request(`${site}/auth/login`, { method: "POST", headers: html })),
    false,
  );
});

test("a missing, placeholder, plain-http or path backend address is refused", () => {
  for (const value of [
    undefined,
    "",
    "https://replace-me.onrender.com",
    "http://dfund-api.onrender.com",
    "https://dfund-api.onrender.com/api",
    "https://user@dfund-api.onrender.com",
  ])
    assert.equal(backendOrigin(value), null, String(value));
  assert.equal(backendOrigin(backend)?.origin, backend);
  assert.equal(backendOrigin("http://127.0.0.1:3101")?.origin, "http://127.0.0.1:3101");
});

test("the proxy secret and Cloudflare's client IP replace anything the caller sent", async () => {
  const request = new Request(`${site}/wallet/test-gas?x=1`, {
    method: "POST",
    headers: {
      cookie: "dfund_session=abc",
      origin: site,
      "content-type": "application/json",
      "x-forwarded-for": "6.6.6.6",
      "x-real-ip": "6.6.6.6",
      "x-dfund-proxy": "guess",
      "x-dfund-client-ip": "6.6.6.6",
      "cf-connecting-ip": "203.0.113.7",
    },
    body: JSON.stringify({ a: 1 }),
  });
  const forwarded = await toBackend(request, new URL(backend), secret);
  assert.equal(forwarded.url, `${backend}/wallet/test-gas?x=1`);
  assert.equal(forwarded.method, "POST");
  assert.equal(forwarded.headers.get("x-dfund-proxy"), secret);
  assert.equal(forwarded.headers.get("x-dfund-client-ip"), "203.0.113.7");
  assert.equal(forwarded.headers.get("x-forwarded-for"), null);
  assert.equal(forwarded.headers.get("x-real-ip"), null);
  assert.equal(forwarded.headers.get("cookie"), "dfund_session=abc");
  assert.equal(forwarded.headers.get("origin"), site);
  assert.equal(forwarded.redirect, "manual");
  assert.deepEqual(await forwarded.json(), { a: 1 });
  const direct = await toBackend(
    new Request(`${site}/config`, {
      headers: { "x-forwarded-for": "6.6.6.6", "x-dfund-client-ip": "6.6.6.6" },
    }),
    new URL(backend),
    secret,
  );
  assert.equal(direct.headers.get("x-forwarded-for"), null);
  assert.equal(direct.headers.get("x-dfund-client-ip"), null);
});

test("the function serves pages from Pages, the API from the backend, and says when unset", async () => {
  const assets: string[] = [];
  const env = {
    BACKEND_ORIGIN: backend,
    PROXY_SECRET: secret,
    ASSETS: {
      fetch: async (request: Request) => {
        assets.push(new URL(request.url).pathname);
        return new Response("<div id=root>", { headers: { "content-type": "text/html" } });
      },
    },
  };
  const original = globalThis.fetch;
  const proxied: string[] = [];
  globalThis.fetch = (async (input: Request) => {
    proxied.push(input.url);
    assert.equal(input.headers.get("x-dfund-proxy"), secret);
    return Response.json(
      { status: "ok" },
      { headers: { "set-cookie": "dfund_session=x; Secure" } },
    );
  }) as typeof fetch;
  try {
    const page = await onRequest({
      request: new Request(`${site}/audit/0x1`, { headers: { accept: "text/html" } }),
      env,
    });
    assert.equal(await page.text(), "<div id=root>");
    const api = await onRequest({ request: new Request(`${site}/health`), env });
    assert.deepEqual(await api.json(), { status: "ok" });
    assert.equal(api.headers.get("set-cookie"), "dfund_session=x; Secure");
    const unset = await onRequest({
      request: new Request(`${site}/health`),
      env: { ...env, BACKEND_ORIGIN: "https://replace-me.onrender.com" },
    });
    assert.equal(unset.status, 503);
    for (const PROXY_SECRET of [undefined, "short"]) {
      const noSecret = await onRequest({
        request: new Request(`${site}/health`),
        env: { ...env, PROXY_SECRET },
      });
      assert.equal(noSecret.status, 503);
    }
  } finally {
    globalThis.fetch = original;
  }
  assert.deepEqual(assets, ["/audit/0x1"]);
  assert.deepEqual(proxied, [`${backend}/health`]);
});
