import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import staticFiles from "@fastify/static";
import Fastify from "fastify";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { isAddress } from "viem";
import { registerAuthRoutes } from "./auth.js";
import { registerDraftRoutes } from "./drafts.js";
import { db, initializeDatabase } from "./db.js";
import { ClientError, requireAddress } from "./helpers.js";
import { registerDemoRpc } from "./demoRpc.js";
import { registerOriginGuard } from "./origin.js";
import { proxySecret, registerProxyGate } from "./proxyGate.js";
import { registerEvidenceRoutes } from "./evidence.js";
import { registerHistoryRoutes, syncAllFunds } from "./indexer.js";
import { registerRelayRoutes, relayerAddress } from "./relayer.js";
import { registerOrganizationRoutes } from "./organizations.js";
import { registerFriendshipRoutes } from "./friendships.js";
import { registerFundFriendInviteRoutes } from "./fundFriendInvites.js";
import { registerTestFundingRoutes } from "./testFunding.js";
import { registerRequestRoutes } from "./requests.js";
import {
  assertFactoryConfig,
  chain,
  creationFactoryAddress,
  fallbackMode,
  legacyFactoryAddress,
  rpcUrl,
  sharedFactoryAddress,
} from "./chain.js";
import { registerFundProfileRoutes } from "./fundProfile.js";
import { registerNotificationRoutes } from "./notifications.js";
import { registerWebNavigation } from "./webNavigation.js";

const local = process.env.DEMO_LOCAL === "1";
const serveWeb = process.env.SERVE_WEB === "1";
const share = process.env.DEMO_SHARE === "1";
if (share && (!local || !serveWeb || process.env.NODE_ENV !== "production"))
  throw new Error("DEMO_SHARE requires local mode, SERVE_WEB and production cookie settings");
if (!local && !isAddress(process.env.FACTORY_ADDRESS ?? ""))
  throw new Error("FACTORY_ADDRESS must be a deployed fund factory address");
assertFactoryConfig();
const webOrigin =
  process.env.WEB_ORIGIN ??
  (serveWeb && process.env.RENDER_EXTERNAL_URL
    ? process.env.RENDER_EXTERNAL_URL
    : "http://localhost:5173");
const app = Fastify({
  logger: { level: local ? "warn" : "info" },
  bodyLimit: 32_768,
  trustProxy: !local,
});
// @fastify/cors allows only GET, HEAD and POST unless told otherwise; the app also sends PATCH,
// PUT and DELETE from another port when the web server and the API run apart (`pnpm demo`).
await app.register(cors, {
  origin: webOrigin,
  credentials: true,
  methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
});
await app.register(cookie);
await initializeDatabase();

// Public API: only the Cloudflare Pages proxy may call it (ADR-014 #10).
const gate = proxySecret();
if (gate) registerProxyGate(app, gate);

// API and RPC share the same origin policy, including Dev Tunnels header rewriting.
registerOriginGuard(app, webOrigin, share);
if (serveWeb) registerWebNavigation(app);

app.setErrorHandler((error, _request, reply) => {
  if (error instanceof ClientError) {
    return reply.code(error.statusCode).send({ error: error.message });
  }
  const status =
    typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 500;
  if (status >= 400 && status < 500) {
    // Fastify's own validation failures, such as a malformed JSON body.
    return reply.code(status).send({ error: "Invalid request" });
  }
  app.log.error(error);
  return reply.code(500).send({ error: "Something went wrong on the server. Please try again." });
});
app.get("/health", async () => {
  await db.query("SELECT 1");
  return { status: "ok", service: "dfund-backend" };
});
// 05-app.md §2.3: `factoryAddress` is the factory for new funds; the relayer only serves old funds.
app.get("/config", async () => ({
  chainId: chain.id,
  factoryAddress: creationFactoryAddress(),
  sharedFactoryAddress: sharedFactoryAddress(),
  legacyFactoryAddress: legacyFactoryAddress(),
  fallbackMode: fallbackMode(),
  explorer: local ? null : "https://sepolia.basescan.org",
  relayer: relayerAddress !== null,
}));
registerAuthRoutes(app);
registerOrganizationRoutes(app);
registerFriendshipRoutes(app);
registerFundFriendInviteRoutes(app);
registerRequestRoutes(app);
registerTestFundingRoutes(app);
registerDraftRoutes(app);
registerHistoryRoutes(app);
registerEvidenceRoutes(app);
registerRelayRoutes(app);
registerFundProfileRoutes(app);
registerNotificationRoutes(app);
if (share) registerDemoRpc(app, { origin: webOrigin, rpcUrl, authorize: requireAddress });

if (serveWeb) {
  const webRoot = resolve(import.meta.dirname, "../../web/dist");
  if (!existsSync(resolve(webRoot, "index.html")))
    throw new Error("SERVE_WEB requires a built apps/web/dist directory");
  await app.register(staticFiles, { root: webRoot, prefix: "/" });
  app.setNotFoundHandler((request, reply) => {
    if (request.method === "GET" && request.headers.accept?.includes("text/html"))
      return reply.sendFile("index.html");
    return reply.code(404).send({ error: "Page not found" });
  });
}

await app.listen({ port: Number(process.env.PORT ?? 3001), host: process.env.HOST ?? "127.0.0.1" });
if (local) {
  const { applyPendingDemoSeed } = await import("./demoSeed.js");
  const log = (message: string) => console.log(message);
  // The dataset import opens seed keys and signs for old club funds, which R-66 allows. The demo funds
  // (plan-1112 S5) sign SharedFund transactions, so the server never runs them (R-74): they are a one-off
  // step that scripts/demo.mjs runs before the server starts.
  void applyPendingDemoSeed(log).catch(() => {
    console.error(
      "Demo dataset import could not write its checkpoint. Existing app data is preserved.",
    );
  });
}
void syncAllFunds(app);
// Anvil mines instantly, so poll often in the demo; public RPCs get a gentler interval.
setInterval(() => void syncAllFunds(app), local ? 3_000 : 30_000).unref();
