import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkDeploymentNetwork, deploymentAccount, loadDeploymentEnv } from "./deploy-config.js";
import { checkPublicDeployment } from "./public-check.js";

const factory = "0x0000000000000000000000000000000000000020";
test("wrong RPC network is rejected before accessing wallet balance", async () => {
  let balanceRead = false;
  await assert.rejects(
    checkDeploymentNetwork(
      {
        getChainId: async () => 1,
        getBalance: async () => {
          balanceRead = true;
          return 1n;
        },
      },
      factory,
    ),
    /Base Sepolia/,
  );
  assert.equal(balanceRead, false);
  await assert.rejects(
    checkDeploymentNetwork(
      {
        getChainId: async () => 84532,
        getBalance: async () => 0n,
      },
      factory,
    ),
    /test ETH/,
  );
});

test("deployment loads sponsor and RPC without overriding process configuration", () => {
  const root = mkdtempSync(join(tmpdir(), "dfund-deploy-"));
  try {
    mkdirSync(join(root, "apps/backend"), { recursive: true });
    writeFileSync(
      join(root, "apps/backend/.env"),
      "RPC_URL=https://file.example\nRELAYER_PRIVATE_KEY=fixture\n",
    );
    writeFileSync(join(root, ".env.deployer"), "DEPLOYER_PRIVATE_KEY=deployer-fixture\n");
    const env: NodeJS.ProcessEnv = { RPC_URL: "https://process.example" };
    loadDeploymentEnv(root, env);
    assert.equal(env.RPC_URL, "https://process.example");
    assert.equal(env.RELAYER_PRIVATE_KEY, "fixture");
    assert.equal(env.DEPLOYER_PRIVATE_KEY, "deployer-fixture");
  } finally {
    assert.ok(root.startsWith(join(tmpdir(), "dfund-deploy-")));
    rmSync(root, { recursive: true, force: true });
  }
});

test("invalid scalar keys fail without disclosing their value", () => {
  for (const key of ["secret-fixture", `0x${"0".repeat(64)}`, `0x${"f".repeat(64)}`]) {
    assert.throws(
      () => deploymentAccount(key, "SPONSOR"),
      (error: Error) => {
        assert.equal(error.message, "SPONSOR must be a valid private key");
        assert.ok(!error.message.includes(key));
        return true;
      },
    );
  }
});

const html =
  '<html><div id="root"></div><script type="module" src="/assets/index.js"></script></html>';
function fixture(overrides: Record<string, Response> = {}) {
  const paths: string[] = [];
  const request: typeof fetch = async (input, init) => {
    assert.equal(init?.method ?? "GET", "GET");
    assert.equal(init?.redirect, "error");
    const path = new URL(String(input)).pathname;
    paths.push(path);
    const responses: Record<string, Response> = {
      "/health": Response.json({ status: "ok", service: "dfund-backend" }),
      "/config": Response.json({
        chainId: 84532,
        factoryAddress: factory,
        sharedFactoryAddress: factory,
        fallbackMode: false,
        relayer: false,
      }),
      "/": new Response(html, { headers: { "content-type": "text/html" } }),
      "/assets/index.js": new Response("// compiled", {
        headers: { "content-type": "text/javascript" },
      }),
      [`/audit/${factory}`]: new Response(html, { headers: { "content-type": "text/html" } }),
      ...overrides,
    };
    return responses[path] ?? new Response("Not found", { status: 404 });
  };
  return { request, paths };
}

test("public hosting checker uses only GET and checks the built asset and deep link", async () => {
  const { request, paths } = fixture();
  assert.equal((await checkPublicDeployment("https://dfund.example", factory, request)).length, 4);
  assert.ok(paths.includes("/assets/index.js"));
  assert.ok(paths.includes(`/audit/${factory}`));
});

test("public hosting checker rejects a healthy API serving the wrong deployment", async () => {
  const { request } = fixture({
    "/config": Response.json({ chainId: 31337, factoryAddress: factory, relayer: false }),
  });
  await assert.rejects(
    checkPublicDeployment("https://dfund.example", factory, request),
    /chain or factory/,
  );
});

test("public hosting checker rejects the vote relay hot key and fallback mode (ADR-014)", async () => {
  for (const [config, reason] of [
    [{ relayer: true }, /relay/],
    [{ fallbackMode: true }, /fallback/],
    [{ sharedFactoryAddress: null }, /SharedFundFactory/],
  ] as const) {
    const { request } = fixture({
      "/config": Response.json({
        chainId: 84532,
        factoryAddress: factory,
        sharedFactoryAddress: factory,
        fallbackMode: false,
        relayer: false,
        ...config,
      }),
    });
    await assert.rejects(checkPublicDeployment("https://dfund.example", factory, request), reason);
  }
});

test("public hosting checker detects missing asset and broken SPA fallback", async () => {
  for (const [path, response, expected] of [
    ["/assets/index.js", new Response("missing", { status: 404 }), /JavaScript asset/],
    [`/audit/${factory}`, new Response("missing", { status: 404 }), /HTTP 404/],
  ] as const) {
    const { request } = fixture({ [path]: response });
    await assert.rejects(
      checkPublicDeployment("https://dfund.example", factory, request),
      expected,
    );
  }
});

test("public checks reject unsafe origins before any HTTP request", async () => {
  const { request, paths } = fixture();
  for (const origin of [
    "http://dfund.example",
    "https://user:pass@dfund.example",
    "https://dfund.example/private",
  ]) {
    await assert.rejects(checkPublicDeployment(origin, factory, request), /HTTPS origin/);
  }
  assert.deepEqual(paths, []);
});
