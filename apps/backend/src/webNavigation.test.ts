import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import staticFiles from "@fastify/static";
import { registerWebNavigation } from "./webNavigation.js";

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "dfund-pages-"));
  await writeFile(
    join(root, "index.html"),
    "<!doctype html><title>DFund</title><div id='root'></div>",
  );
  const app = Fastify();
  registerWebNavigation(app);
  for (const path of ["/organizations", "/organizations/:id", "/requests/:id"]) {
    app.get(path, async (request, reply) => {
      if (!request.headers.cookie) return reply.code(401).send({ error: "Sign in to continue" });
      return { source: "api" };
    });
  }
  app.get("/config", async () => ({ source: "config" }));
  await app.register(staticFiles, { root });
  return app;
}

test("direct organization and request links serve the frontend before API authentication", async (t) => {
  const app = await fixture();
  t.after(() => app.close());
  for (const url of [
    "/organizations",
    "/organizations/123",
    "/requests/123",
    "/organizations?created=123",
  ]) {
    const response = await app.inject({
      method: "GET",
      url,
      headers: { accept: "text/html,application/xhtml+xml" },
    });
    assert.equal(response.statusCode, 200, response.body);
    assert.match(String(response.headers["content-type"]), /text\/html/);
    assert.match(response.body, /<title>DFund<\/title>/);
    assert.match(String(response.headers.vary), /Accept/);
  }
});

test("JSON fetches keep their API authorization and payload on the same URLs", async (t) => {
  const app = await fixture();
  t.after(() => app.close());
  for (const url of ["/organizations", "/organizations/123", "/requests/123"]) {
    for (const accept of ["*/*", "application/json"]) {
      const denied = await app.inject({ method: "GET", url, headers: { accept } });
      assert.equal(denied.statusCode, 401);
      assert.equal(denied.json().error, "Sign in to continue");
      const response = await app.inject({
        method: "GET",
        url,
        headers: { accept, cookie: "session=fixture" },
      });
      assert.equal(response.statusCode, 200);
      assert.deepEqual(response.json(), { source: "api" });
      assert.match(String(response.headers.vary), /Accept/);
    }
  }
});

test("page negotiation never intercepts unrelated API URLs or mutations", async (t) => {
  const app = await fixture();
  t.after(() => app.close());
  assert.deepEqual(
    (await app.inject({ method: "GET", url: "/config", headers: { accept: "text/html" } })).json(),
    { source: "config" },
  );
  const post = await app.inject({
    method: "POST",
    url: "/organizations",
    headers: { accept: "text/html" },
  });
  assert.equal(post.statusCode, 404);
});
